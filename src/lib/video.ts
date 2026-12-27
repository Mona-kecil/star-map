// What a buyer asks for. The page, the API and the sky engine all share these tables.

type City = { lat: number; lon: number; utc: 7 | 8 | 9 };

export const CITIES = {
  Jakarta: { lat: -6.2, lon: 106.82, utc: 7 },
  Bandung: { lat: -6.92, lon: 107.61, utc: 7 },
  Bogor: { lat: -6.6, lon: 106.8, utc: 7 },
  Semarang: { lat: -6.97, lon: 110.42, utc: 7 },
  Yogyakarta: { lat: -7.8, lon: 110.37, utc: 7 },
  Solo: { lat: -7.57, lon: 110.82, utc: 7 },
  Malang: { lat: -7.98, lon: 112.63, utc: 7 },
  Surabaya: { lat: -7.26, lon: 112.75, utc: 7 },
  Medan: { lat: 3.6, lon: 98.67, utc: 7 },
  Padang: { lat: -0.95, lon: 100.35, utc: 7 },
  Palembang: { lat: -2.98, lon: 104.76, utc: 7 },
  "Bandar Lampung": { lat: -5.45, lon: 105.27, utc: 7 },
  Pontianak: { lat: -0.03, lon: 109.33, utc: 7 },
  Denpasar: { lat: -8.65, lon: 115.22, utc: 8 },
  Mataram: { lat: -8.58, lon: 116.12, utc: 8 },
  Banjarmasin: { lat: -3.32, lon: 114.59, utc: 8 },
  Balikpapan: { lat: -1.27, lon: 116.83, utc: 8 },
  Makassar: { lat: -5.15, lon: 119.43, utc: 8 },
  Manado: { lat: 1.49, lon: 124.84, utc: 8 },
  Kupang: { lat: -10.18, lon: 123.6, utc: 8 },
  Ambon: { lat: -3.7, lon: 128.18, utc: 9 },
  Jayapura: { lat: -2.53, lon: 140.72, utc: 9 },
} as const satisfies Record<string, City>;
export type CityName = keyof typeof CITIES;

/** Every kind of night, and its caption in the video. */
export const MOMENTS = {
  lahir_kamu: "malam kamu lahir",
  lahir_aku: "malam aku lahir",
  ketemu: "malam pertama kita ketemu",
  rasa: "malam aku mulai suka kamu",
  jadian: "malam kita jadian",
  nikah: "malam kita nikah",
  favorit: "malam favorit kita",
  lahir_ibu: "malam Ibu lahir",
  jadi_ibu: "malam Ibu jadi Ibu",
  ketemu_lagi: "malam kita ketemu lagi",
} as const;
export type MomentId = keyof typeof MOMENTS;

/** Who the gift is for decides which nights are offered. */
export const TEMPLATES = {
  pasangan: {
    label: "Buat pasangan",
    moments: ["lahir_kamu", "lahir_aku", "ketemu", "rasa", "jadian", "nikah", "favorit", "ketemu_lagi"],
  },
  ibu: { label: "Buat Ibu", moments: ["lahir_ibu", "jadi_ibu", "favorit", "ketemu_lagi"] },
} as const satisfies Record<string, { label: string; moments: readonly MomentId[] }>;
export type TemplateId = keyof typeof TEMPLATES;

/** The strips the photos are printed on. */
export const FRAMES = {
  putih: "Putih polos",
  pink: "Pink hati",
  macan: "Macan pink",
  biru: "Biru bintang",
  hitam: "Item kilau",
} as const;
export type FrameId = keyof typeof FRAMES;

/** Constellations that get a name. Order is the order of the menu. */
export const CONSTELLATIONS = {
  Ari: "Aries",
  Tau: "Taurus",
  Gem: "Gemini",
  Cnc: "Cancer",
  Leo: "Leo",
  Vir: "Virgo",
  Lib: "Libra",
  Sco: "Scorpio (Klopo Doyong)",
  Sgr: "Sagitarius",
  Cap: "Capricorn",
  Aqr: "Aquarius",
  Psc: "Pisces",
  Ori: "Orion (Waluku)",
  Cru: "Salib Selatan (Gubug Penceng)",
  Cen: "Centaurus",
  CMa: "Canis Major",
  Peg: "Pegasus",
  And: "Andromeda",
  Cas: "Cassiopeia",
  Per: "Perseus",
  Aur: "Auriga",
  Cyg: "Cygnus",
  Lyr: "Lyra",
  Aql: "Aquila",
  UMa: "Ursa Major",
  Car: "Carina",
  Cet: "Cetus",
  Eri: "Eridanus",
} as const;
export type ConstellationId = keyof typeof CONSTELLATIONS;

export type Night = {
  moment: MomentId;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local clock time, HH:MM. */
  time: string;
  city: CityName;
  /** The constellation that glows. "auto" picks a famous one that is up, "none" lights nothing. */
  glow: ConstellationId | "auto" | "none";
};

export type VideoRequest = {
  template: TemplateId;
  frame: FrameId;
  names: string;
  message: string;
  /** Oldest first. A "ketemu_lagi" night, the only kind still to come, is therefore last. */
  nights: Night[];
};

/** `nights` counts the past nights. One "ketemu_lagi" may come on top. */
export const LIMITS = { names: 32, message: 60, firstYear: 1920, nights: 3, yearsAhead: 2 } as const;
export const PRICE = 67_000;

const has = <T extends object>(table: T, key: unknown): key is keyof T =>
  typeof key === "string" && Object.hasOwn(table, key);
const line = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text && [...text].length <= max ? text : null;
};
const isDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(+day) && day.toISOString().startsWith(value) && day.getUTCFullYear() >= LIMITS.firstYear;
};

/** The real moment of a night, in UTC milliseconds. */
export const instant = ({ date, time, city }: Pick<Night, "date" | "time" | "city">) =>
  Date.parse(`${date}T${time}:00+0${CITIES[city].utc}:00`);

/** UTC+14 is the furthest ahead any date on Earth can be. */
const hasHappened = (date: string) => Date.parse(`${date}T00:00:00Z`) <= Date.now() + 14 * 3_600_000;
const isWithinReach = (at: number) => {
  const limit = new Date();
  limit.setUTCFullYear(limit.getUTCFullYear() + LIMITS.yearsAhead);
  return at <= +limit;
};

function parseNight(input: unknown, offered: readonly MomentId[], fresh: boolean): Night | null {
  if (typeof input !== "object" || input === null) return null;
  const { moment, date, time, city, glow } = input as Record<string, unknown>;
  if (!has(MOMENTS, moment) || !offered.includes(moment)) return null;
  if (!isDate(date) || typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  if (!has(CITIES, city)) return null;
  if (glow !== "auto" && glow !== "none" && !has(CONSTELLATIONS, glow)) return null;
  const night: Night = { moment, date, time, city, glow };
  if (moment !== "ketemu_lagi") return hasHappened(date) ? night : null;
  const at = instant(night);
  return isWithinReach(at) && (!fresh || at > Date.now()) ? night : null;
}

/**
 * Parses anything from outside into a VideoRequest, or null when a field is missing or wrong.
 * `fresh` is for a new order: its "ketemu_lagi" must still be ahead. A stored order keeps opening after that day.
 */
export function parseVideo(input: unknown, { fresh = false } = {}): VideoRequest | null {
  if (typeof input !== "object" || input === null) return null;
  const { template, frame, names, message, nights } = input as Record<string, unknown>;
  const who = line(names, LIMITS.names);
  const words = line(message, LIMITS.message);
  if (!who || !words || !has(TEMPLATES, template) || !has(FRAMES, frame)) return null;
  if (!Array.isArray(nights) || nights.length > LIMITS.nights + 1) return null;

  const parsed: Night[] = [];
  for (const one of nights) {
    const night = parseNight(one, TEMPLATES[template].moments, fresh);
    if (!night || parsed.some((other) => other.moment === night.moment)) return null;
    parsed.push(night);
  }
  parsed.sort((a, b) => instant(a) - instant(b));

  const again = parsed.findIndex((night) => night.moment === "ketemu_lagi");
  const past = parsed.length - (again < 0 ? 0 : 1);
  if (past < 1 || past > LIMITS.nights) return null;
  // The video ends on the reunion, so nothing may come after it.
  if (again >= 0 && again !== parsed.length - 1) return null;
  return { template, frame, names: who, message: words, nights: parsed };
}
