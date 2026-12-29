import { expect, test } from "vite-plus/test";
import { CONSTELLATIONS, type StoryNight, type StoryRequest } from "../../src/lib/video";
import { companion } from "../../src/sky/companion";
import { observe, STARS, type Vec3 } from "../../src/sky/observe";
import { GRID, nightOf, skyAt, type Timeline, timeline } from "../../src/sky/timeline";

const NOW = new Date("2026-12-28T12:00:00Z");

const surabaya: StoryNight = {
  moment: "malam aku lahir",
  date: "2002-03-09",
  time: "20:00",
  city: "Surabaya",
  glow: "auto",
};
const medan: StoryNight = {
  moment: "pertama kali jauh dari rumah",
  date: "2018-07-21",
  time: "02:30",
  city: "Medan",
  glow: "auto",
};
const jogja: StoryNight = {
  moment: "malam pertama ketemu",
  date: "2025-02-14",
  time: "20:00",
  city: "Yogyakarta",
  glow: "auto",
};
const stretch: StoryNight = {
  moment: "malam yang berat",
  date: "2024-02-01",
  until: "2024-02-29",
  time: "20:00",
  city: "Jakarta",
  soft: true,
  glow: "auto",
};

const request = (...nights: StoryNight[]): StoryRequest => ({
  who: "kamu",
  born: nights[0]?.date ?? "2002-03-09",
  names: "Buat aku",
  message: "makasih udah bertahan sejauh ini",
  nights,
});
const made = (story: StoryRequest, closing = "") => timeline(story, NOW, closing) as Timeline;

/** The largest distance between where a star is drawn and where astronomy puts it. */
function drift(line: Timeline, t: number, night: Pick<StoryNight, "date" | "time" | "city">) {
  const drawn = skyAt(line, t).horizontal;
  const truth = observe(night)!.horizontal;
  return Math.max(...STARS.map(({ at }) => Math.hypot(...drawn(at).map((value, i) => value - truth(at)[i]!))));
}

test("solo night has one stop with a longer rewind and finale, and no closing malam ini", () => {
  const line = made(request(jogja));
  expect(line.stops).toHaveLength(1);
  expect(line.stops[0]!.moment).toBe(jogja.moment);
  expect(line.stops[0]!.start).toBeCloseTo(line.opening + 8, 9);
  expect(line.stops[0]!.end - line.stops[0]!.start).toBeCloseTo(4.7, 9);
  expect(line.duration).toBeCloseTo(line.stops[0]!.end + GRID, 9);
});

test("multi-night stories append a closing malam ini stop with optional companion note", () => {
  const note = "cahaya Sirius malam ini berangkat tahun 2018, waktu kamu umur 16";
  const line = made(request(surabaya, jogja), note);
  expect(line.stops).toHaveLength(3);
  expect(line.stops.map((s) => s.moment)).toEqual([surabaya.moment, jogja.moment, null]);
  expect(line.stops[2]!.night.note).toBe(note);
  expect(line.stops[2]!.night.date).toBe("2026-12-28");
  expect(line.stops[2]!.night.city).toBe("Yogyakarta");
  // Each stop begins after the one before it has ended.
  line.stops.forEach((stop, i) => expect(stop.start).toBeGreaterThan(i ? line.stops[i - 1]!.end : line.opening));
  expect(line.duration).toBeCloseTo(line.stops.at(-1)!.end + GRID, 9);
});

test("every star is where astronomy says at every stop, including the start of a month stretch", () => {
  const line = made(request(surabaya, stretch, jogja));
  const tonight = { date: "2026-12-28", time: "20:00", city: "Yogyakarta" } as const;
  const expected = [surabaya, stretch, jogja, tonight];
  expect(line.stops).toHaveLength(expected.length);
  line.stops.forEach((stop, i) => {
    expect(drift(line, stop.start, expected[i]!)).toBeLessThan(1e-9);
    if (stop.days === 0) {
      expect(drift(line, stop.end, expected[i]!)).toBeLessThan(1e-9);
    } else {
      // At the end of a month stretch, the sky has rotated by ~1 deg/day to match `until`.
      expect(stop.days).toBe(28);
      expect(drift(line, stop.end, { ...stretch, date: stretch.until! })).toBeLessThan(2e-3);
    }
  });
});

test("the sky never jumps across transitions or month stretches, and turns forward after the rewind", () => {
  const line = made(request(surabaya, medan, stretch, jogja));
  const pole: Vec3 = [0, 0, 1];
  const sirius = STARS.reduce((best, star) => (star.mag < best.mag ? star : best));
  const step = 1 / 2000;
  let widest = 0;
  for (let t = step; t <= line.duration; t += step) {
    const before = skyAt(line, t - step);
    const after = skyAt(line, t);
    for (const v of [sirius.at, pole]) {
      const move = Math.hypot(...after.horizontal(v).map((value, i) => value - before.horizontal(v)[i]!));
      widest = Math.max(widest, move);
    }
    // Time runs backward on the first leg and forward on every other one.
    const turned = after.remaining - before.remaining;
    if (after.moving && before.moving && after.index === before.index && Math.abs(turned) > 1e-9) {
      expect(Math.sign(turned)).toBe(after.index === 0 ? -1 : 1);
    }
  }
  expect(widest).toBeLessThan(0.02);
});

test("nightOf starts at 0, increases monotonically across a stretch, and ends at days", () => {
  const stop = { start: 10, end: 16.4, days: 28 };
  expect(nightOf(stop, 10)).toBe(0);
  expect(nightOf(stop, 10.55)).toBeCloseTo(0, 9);
  expect(nightOf(stop, 16.4)).toBe(28);
  let prev = 0;
  for (let t = 10; t <= 16.4; t += 0.2) {
    const cur = nightOf(stop, t);
    expect(cur).toBeGreaterThanOrEqual(prev);
    expect(cur).toBeLessThanOrEqual(28);
    prev = cur;
  }
});

test("auto lights a different constellation at each stop while another is up", () => {
  const same = (moment: string): StoryNight => ({ ...jogja, moment });
  const line = made(request(same("malam 1"), same("malam 2"), same("malam 3")));
  const picks = line.stops.map((stop) => stop.pick);
  expect(new Set(picks).size).toBe(picks.length);
  for (const pick of picks) expect(Object.keys(CONSTELLATIONS)).toContain(pick);
});

test("auto leaves alone a constellation the buyer chose for another stop", () => {
  const alone = made(request(jogja)).stops[0]!.pick!;
  const line = made(request({ ...jogja, moment: "malam 1", date: "2025-02-13" }, { ...jogja, glow: alone }));
  expect(line.stops[1]!.pick).toBe(alone);
  expect(line.stops[0]!.pick).not.toBe(alone);
});

test("has no running order while a date is missing", () => {
  expect(timeline(request({ ...jogja, date: "" }), NOW)).toBeNull();
});

test("companion finds a bright star above horizon tonight whose light left after birth", () => {
  // In late December at 20:00 WIB in Jakarta, Capella/Aldebaran/Sirius/Procyon are up depending on season.
  const result = companion([surabaya, jogja], "1998-05-14", NOW, "kamu");
  expect(result).not.toBeNull();
  expect(result!.line).toMatch(/^cahaya .+ malam ini berangkat tahun \d{4}, waktu kamu umur \d+$/);

  // Verify the star really is above the horizon tonight in Yogyakarta.
  const tonight = observe({ date: "2026-12-28", time: "20:00", city: "Yogyakarta" })!;
  expect(tonight.horizontal(result!.at)[2]).toBeGreaterThanOrEqual(0.2);

  // Too young: born 2 years ago, nearest star in NEAR is Sirius (8.6 ly).
  expect(companion([jogja], "2024-12-01", NOW, "kamu")).toBeNull();
  // Missing birth date.
  expect(companion([jogja], undefined, NOW, "kamu")).toBeNull();
});
