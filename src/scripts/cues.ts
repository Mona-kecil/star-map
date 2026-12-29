// Pure memory cues, eclipse lookup, moon icon SVG, and secret star check. No DOM.
import {
  Body,
  EclipseKind,
  Equator,
  Horizon,
  Illumination,
  MoonPhase,
  NextLunarEclipse,
  Observer,
  SearchLunarEclipse,
} from "astronomy-engine";
import {
  CITIES,
  type CityName,
  type DraftState,
  draftToRequest,
  formatDateId,
  hasUsableBirth,
  isDate,
  type PickNight,
  type Sure,
  WHO,
} from "../lib/video";
import { companion } from "../sky/companion";

const DAY = 86_400_000;

export type Cue = {
  id: string;
  title: string;
  ask: string;
  date?: string;
  hour?: string;
  sure: Sure;
  soft?: boolean;
  caption: string;
};

/** Whole years lived between two YYYY-MM-DD dates. */
export function age(born: string, date: string): number {
  return Number(date.slice(0, 4)) - Number(born.slice(0, 4)) - (date.slice(5) < born.slice(5) ? 1 : 0);
}

let moonCount = 0;

/** The Moon as it was lit on that date. The bright side is on the right while it grows. */
export function moonSvg(date: Date, size: number, red = false): string {
  const lit = Illumination(Body.Moon, date).phase_fraction;
  const grow = MoonPhase(date) < 180;
  const k = Math.abs(1 - 2 * lit) * 48;
  const id = `m${++moonCount}`;
  const path = `M50 2A48 48 0 0 1 50 98A${k} 48 0 0 ${lit > 0.5 ? 1 : 0} 50 2Z`;
  return `<svg class="moon" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="${id}" cx=".42" cy=".38"><stop offset="0" stop-color="${red ? "#f3a06c" : "#fffaf0"}"/><stop offset="1" stop-color="${red ? "#8e3b2c" : "#dccfb4"}"/></radialGradient><clipPath id="${id}c"><path d="${path}"/></clipPath></defs><circle cx="50" cy="50" r="48" fill="#232a52"/><g transform="${grow ? "" : "matrix(-1 0 0 1 100 0)"}"><path d="${path}" fill="url(#${id})"/><g fill="#a99d86" opacity=".26" clip-path="url(#${id}c)"><circle cx="62" cy="34" r="11"/><circle cx="73" cy="55" r="8"/><circle cx="55" cy="66" r="7"/><circle cx="38" cy="36" r="9"/><circle cx="33" cy="60" r="10"/></g></g></svg>`;
}

/** Total eclipses of the Moon high enough to see from their city, from age five on. */
export function eclipses(born: string, city: CityName, now = new Date()): Cue[] {
  if (!isDate(born)) return [];
  const { lat, lon, utc } = CITIES[city];
  const observer = new Observer(lat, lon, 10);
  const start = new Date(Date.parse(`${born}T00:00:00Z`) + 5 * 365.25 * DAY);
  if (start >= now) return [];
  const out: Cue[] = [];
  for (let e = SearchLunarEclipse(start); e.peak.date < now; e = NextLunarEclipse(e.peak)) {
    if (e.kind !== EclipseKind.Total) continue;
    const eq = Equator(Body.Moon, e.peak, observer, true, true);
    if (Horizon(e.peak, observer, eq.ra, eq.dec).altitude < 10) continue;
    const local = new Date(+e.peak.date + utc * 3_600_000);
    const date = local.toISOString().slice(0, 10);
    const h = local.getUTCHours();
    out.push({
      id: `e${date}`,
      date,
      hour: local.toISOString().slice(11, 16),
      sure: "tanggal",
      title: "Malam blood moon",
      caption: "malam blood moon",
      ask:
        h < 12
          ? `Bulannya memerah sekitar jam ${h} pagi. Ada yang bela-belain bangun?`
          : `Bulannya memerah sekitar jam ${h - 12} malam. Lagi di mana waktu itu?`,
    });
  }
  return out;
}

/** Memory cues alternating sky-dated events and personal milestones, excluding already-picked ids. */
export function cues(draft: Pick<DraftState, "who" | "born" | "city" | "picks">, now = new Date()): Cue[] {
  if (!hasUsableBirth(draft.born, now)) return [];
  const today = now.toISOString().slice(0, 10);
  const you = WHO[draft.who].pronoun;
  const me = draft.who === "aku";
  const at = (y: number) => `${Number(draft.born.slice(0, 4)) + y}-07-01`;
  const years = age(draft.born, today);
  const dated: Cue[] = [...eclipses(draft.born, draft.city, now)];
  const add = (date: string, from: number, to: number, c: Omit<Cue, "id" | "date">) => {
    const n = age(draft.born, date);
    if (date < today && n >= from && n <= to) dated.push({ id: date, date, ...c });
  };
  add("1983-06-11", 5, 90, {
    sure: "tanggal",
    title: "Gerhana matahari total di Jawa",
    caption: "malam setelah gerhana",
    ask: "Siangnya mendadak gelap. Malamnya, apa yang diceritain orang rumah?",
  });
  add("1999-12-31", 5, 90, {
    sure: "tanggal",
    title: "Malam tahun 2000",
    caption: "malam tahun 2000",
    ask: "Ngerayain sama siapa?",
  });
  add("2020-03-16", 6, 23, {
    sure: "bulan",
    title: "Katanya libur dua minggu",
    caption: "katanya libur dua minggu",
    ask: "Awal pandemi. Malam-malam pertama di rumah rasanya gimana?",
  });
  const life: Cue[] = [
    {
      id: "ubah",
      sure: "bulan",
      date: at(Math.min(years, 20)),
      title: "Malam yang mengubah sesuatu",
      caption: "malam yang mengubah semuanya",
      ask: `Setelah malam itu, hidup ${you} beda. Apa yang terjadi?`,
    },
    ...(years >= 17
      ? [
          {
            id: "pindah",
            sure: "bulan" as const,
            date: at(18),
            title: "Malam pertama jauh dari rumah",
            caption: "pertama kali jauh dari rumah",
            ask: "Kos baru, kota baru. Yang pertama dikangenin apa?",
          },
        ]
      : []),
    {
      id: "takbir",
      sure: "tahun",
      date: at(Math.min(years, 12)),
      title: "Malam takbiran paling diinget",
      caption: "malam takbiran",
      ask: "Rumah siapa, dan siapa aja yang masih kumpul?",
    },
    ...(me || draft.who === "pasangan"
      ? [
          {
            id: "ketemu",
            sure: "bulan" as const,
            date: at(Math.min(years, 19)),
            title: "Malam ketemu orang itu",
            caption: "malam pertama ketemu",
            ask: "Hal pertama yang kamu perhatiin dari dia?",
          },
        ]
      : []),
    ...(draft.who === "ibu" || draft.who === "ayah"
      ? [
          {
            id: "anak",
            sure: "tanggal" as const,
            date: at(Math.min(years, 27)),
            title: `Malam ${you} jadi orang tua`,
            caption: `malam ${you} jadi orang tua`,
            ask: "Itu malam kamu lahir. Pernah diceritain?",
          },
        ]
      : []),
  ];
  // Alternate: something the sky can date, then something only they can.
  dated.sort((x, y) => Math.abs(age(draft.born, x.date!) - 18) - Math.abs(age(draft.born, y.date!) - 18));
  const mixed: Cue[] = [];
  for (let i = 0; i < Math.max(dated.length, life.length); i++) {
    if (dated[i]) mixed.push(dated[i]!);
    if (life[i]) mixed.push(life[i]!);
  }
  return mixed.filter((c) => !draft.picks.some((p) => p.id === c.id));
}

export function whenLabel(pick: Pick<PickNight, "sure" | "date">): string {
  if (pick.sure === "tanggal") return formatDateId(pick.date, { day: "numeric", month: "long", year: "numeric" });
  if (pick.sure === "bulan") return `sekitar ${formatDateId(pick.date, { month: "long", year: "numeric" })}`;
  return `sekitar tahun ${pick.date.slice(0, 4)}`;
}

/** Matches the companion star check used by the video engine, so the teaser never lies. */
export function hasSecretStar(draft: DraftState, now = new Date()): boolean {
  const req = draftToRequest(draft, now);
  if (!req) return false;
  return companion(req.nights, req.born, now, req.who) !== null;
}
