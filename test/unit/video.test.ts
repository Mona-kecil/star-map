import { expect, test } from "vite-plus/test";
import {
  blankDraft,
  type DraftState,
  draftToRequest,
  LIMITS,
  moonPhaseId,
  parseDraft,
  type PickNight,
} from "../../src/lib/video";
import { age, cues, eclipses, hasSecretStar, moonSvg, whenLabel } from "../../src/scripts/cues";
import { companion } from "../../src/sky/companion";

const NOW = new Date("2026-12-28T12:00:00Z");

const samplePick = (overrides: Partial<PickNight> = {}): PickNight => ({
  id: "p1",
  caption: "malam pertama ketemu",
  sure: "tanggal",
  date: "2024-08-17",
  city: "Yogyakarta",
  note: "hujan deras di alun-alun",
  ...overrides,
});

const sampleDraft = (overrides: Partial<DraftState> = {}): DraftState => ({
  who: "aku",
  born: "1998-05-14",
  city: "Jakarta",
  page: 0,
  picks: [],
  title: "",
  message: "",
  ...overrides,
});

test("parseDraft returns a clean blank draft for non-objects and honors fallbackWho", () => {
  for (const bad of [null, undefined, 42, "str", []]) {
    expect(parseDraft(bad, "ibu")).toEqual(blankDraft("ibu"));
  }
});

test("parseDraft keeps valid fields, clips text, and sanitizes invalid values", () => {
  const parsed = parseDraft({
    who: "constructor",
    born: "1998-05-14",
    city: "constructor",
    page: -2,
    title: "a".repeat(LIMITS.title + 10),
    message: "b".repeat(LIMITS.message + 10),
    picks: [
      {
        id: "ok",
        caption: "c".repeat(LIMITS.caption + 5),
        sure: "tanggal",
        date: "2020-03-16",
        city: "Atlantis",
        note: "d".repeat(LIMITS.note + 5),
        hour: "21:30",
        soft: true,
      },
      // Duplicate id is dropped.
      { id: "ok", caption: "dup", sure: "tanggal", date: "2021-01-01", city: "Bandung", note: "" },
      // Bad date, bad sure, pre-1920 date, missing id are dropped.
      { id: "bad1", caption: "x", sure: "tanggal", date: "2025-02-30", city: "Jakarta", note: "" },
      { id: "bad2", caption: "x", sure: "minggu", date: "2020-01-01", city: "Jakarta", note: "" },
      { id: "bad3", caption: "x", sure: "tanggal", date: "1919-12-31", city: "Jakarta", note: "" },
      { id: "", caption: "x", sure: "tanggal", date: "2020-01-01", city: "Jakarta", note: "" },
    ],
  });

  expect(parsed).toEqual({
    who: "aku",
    born: "1998-05-14",
    city: "Jakarta",
    page: 0,
    title: "a".repeat(LIMITS.title),
    message: "b".repeat(LIMITS.message),
    picks: [
      {
        id: "ok",
        caption: "c".repeat(LIMITS.caption),
        sure: "tanggal",
        date: "2020-03-16",
        city: "Jakarta",
        note: "d".repeat(LIMITS.note),
        hour: "21:30",
        soft: true,
      },
    ],
  });
});

test("draftToRequest rejects missing, invalid, today, or future birth dates", () => {
  for (const born of ["", "2025-02-30", "1919-12-31", "2026-12-28", "2026-12-29", "2099-01-01"]) {
    expect(draftToRequest(sampleDraft({ born }), NOW)).toBeNull();
  }
});

test("draftToRequest builds birth night with defaults and respects pronouns", () => {
  const selfReq = draftToRequest(sampleDraft(), NOW)!;
  expect(selfReq.who).toBe("kamu");
  expect(selfReq.names).toBe("Buat aku");
  expect(selfReq.message).toBe("makasih udah bertahan sejauh ini");
  expect(selfReq.nights).toHaveLength(1);
  expect(selfReq.nights[0]?.moment).toBe("malam aku lahir");
  expect(selfReq.nights[0]?.note).toMatch(/malam,/);

  const ibuReq = draftToRequest(sampleDraft({ who: "ibu", title: "Buat Mama", message: "terima kasih" }), NOW)!;
  expect(ibuReq.who).toBe("Ibu");
  expect(ibuReq.names).toBe("Buat Mama");
  expect(ibuReq.message).toBe("terima kasih");
  expect(ibuReq.nights[0]?.moment).toBe("malam Ibu lahir");
});

test("draftToRequest handles exact dates, month stretches with clamping, years, soft flag, and chronological sorting", () => {
  const draft = sampleDraft({
    born: "1998-05-14",
    picks: [
      // Month stretch in current month clamps `until` to today.
      samplePick({ id: "now-month", sure: "bulan", date: "2026-12-15", caption: "bulan ini", soft: true }),
      // Year-only pick sets `about`.
      samplePick({ id: "yr", sure: "tahun", date: "2010-07-01", caption: "malam takbiran", note: "  kumpul  " }),
      // Exact date with custom hour.
      samplePick({ id: "exact", sure: "tanggal", date: "2018-01-31", hour: "20:29", caption: "malam blood moon" }),
      // Month stretch in birth month clamps `date` to `born`.
      samplePick({ id: "birth-month", sure: "bulan", date: "1998-05-20", caption: "bulan lahir" }),
      // Regular month stretch (Feb 2024 leap year -> 29 days).
      samplePick({ id: "leap", sure: "bulan", date: "2024-02-15", caption: "februari kabisat" }),
    ],
  });

  const req = draftToRequest(draft, NOW)!;
  expect(req.nights.map((n) => n.moment)).toEqual([
    "malam aku lahir",
    "bulan lahir",
    "malam takbiran",
    "malam blood moon",
    "februari kabisat",
    "bulan ini",
  ]);

  const birthMonth = req.nights[1]!;
  expect(birthMonth.date).toBe("1998-05-14");
  expect(birthMonth.until).toBe("1998-05-31");

  const yearOnly = req.nights[2]!;
  expect(yearOnly.about).toBe("sekitar 2010");
  expect(yearOnly.note).toBe("kumpul");

  const exact = req.nights[3]!;
  expect(exact.date).toBe("2018-01-31");
  expect(exact.time).toBe("20:29");
  expect(exact.until).toBeUndefined();
  expect(exact.about).toBeUndefined();

  const leap = req.nights[4]!;
  expect(leap.date).toBe("2024-02-01");
  expect(leap.until).toBe("2024-02-29");

  const currentMonth = req.nights[5]!;
  expect(currentMonth.date).toBe("2026-12-01");
  expect(currentMonth.until).toBe("2026-12-28");
  expect(currentMonth.soft).toBe(true);
});

test("moonPhaseId labels full, new, waxing, and waning moons accurately", () => {
  // Total lunar eclipse peak on 2018-01-31 13:29 UTC is full moon.
  const full = moonPhaseId(new Date("2018-01-31T13:29:00Z"));
  expect(full.fraction).toBeGreaterThan(0.99);
  expect(full.label).toBe("purnama");

  // Solar eclipse on 2024-04-08 18:17 UTC is new moon.
  const dark = moonPhaseId(new Date("2024-04-08T18:17:00Z"));
  expect(dark.fraction).toBeLessThan(0.02);
  expect(dark.label).toBe("bulan baru, langitnya gelap");

  // Four days after new moon: waxing crescent.
  const waxing = moonPhaseId(new Date("2024-04-12T18:00:00Z"));
  expect(waxing.label).toBe("sabit yang lagi tumbuh");

  // Four days before new moon: waning crescent.
  const waning = moonPhaseId(new Date("2024-04-04T18:00:00Z"));
  expect(waning.label).toBe("sabit tipis menjelang pagi");
});

test("cues helpers compute age, eclipses, cues, labels, moon SVG, and secret star consistently", () => {
  expect(age("1998-05-14", "2026-05-13")).toBe(27);
  expect(age("1998-05-14", "2026-05-14")).toBe(28);

  const foundEclipses = eclipses("1998-05-14", "Jakarta", NOW);
  expect(foundEclipses.length).toBeGreaterThan(0);
  // 2018-01-31 total lunar eclipse was high in the evening sky over Jakarta.
  const jan2018 = foundEclipses.find((c) => c.date === "2018-01-31");
  expect(jan2018).toBeDefined();
  expect(jan2018?.id).toBe("e2018-01-31");
  expect(jan2018?.sure).toBe("tanggal");
  expect(jan2018?.hour).toMatch(/^\d{2}:\d{2}$/);

  const draft = sampleDraft({ who: "ibu", born: "1975-08-20" });
  const list = cues(draft, NOW);
  expect(list.some((c) => c.id === "anak")).toBe(true);
  expect(list.some((c) => c.id === "1983-06-11")).toBe(true);
  expect(list.some((c) => c.id === "1999-12-31")).toBe(true);

  const filtered = cues({ ...draft, picks: [samplePick({ id: "anak" })] }, NOW);
  expect(filtered.some((c) => c.id === "anak")).toBe(false);

  expect(whenLabel({ sure: "tanggal", date: "2024-08-17" })).toBe("17 Agustus 2024");
  expect(whenLabel({ sure: "bulan", date: "2024-08-15" })).toBe("sekitar Agustus 2024");
  expect(whenLabel({ sure: "tahun", date: "2024-07-01" })).toBe("sekitar tahun 2024");

  const svg = moonSvg(new Date("2018-01-31T13:29:00Z"), 40, true);
  expect(svg).toContain("<svg");
  expect(svg).toContain("#f3a06c");

  // hasSecretStar agrees with companion() on draftToRequest().
  const req = draftToRequest(draft, NOW)!;
  expect(hasSecretStar(draft, NOW)).toBe(companion(req.nights, req.born, NOW, req.who) !== null);
  expect(hasSecretStar(sampleDraft({ born: "2024-01-01" }), NOW)).toBe(false);
});
