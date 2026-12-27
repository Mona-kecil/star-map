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

/** Occasion on the form, and the line it puts above the names in the video. */
export const OCCASIONS = {
  Jadian: "malam kita jadian",
  "Ulang tahun": "malam kamu lahir",
  "Pertama ketemu": "malam pertama kita ketemu",
  Nikah: "malam kita nikah",
  "Malam favorit 2026": "malam favorit kita di 2026",
} as const;
export type Occasion = keyof typeof OCCASIONS;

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

export type VideoRequest = {
  names: string;
  message: string;
  occasion: Occasion;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local clock time, HH:MM. */
  time: string;
  city: CityName;
  /** The constellation that glows. "auto" picks a famous one that is up, "none" lights nothing. */
  glow: ConstellationId | "auto" | "none";
};

export const LIMITS = { names: 32, message: 60, firstYear: 1920 } as const;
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
  // UTC+14 is the furthest ahead any date on Earth can be.
  return (
    !Number.isNaN(+day) &&
    day.toISOString().startsWith(value) &&
    day.getUTCFullYear() >= LIMITS.firstYear &&
    +day <= Date.now() + 14 * 3_600_000
  );
};

/** Parses anything from outside into a VideoRequest, or null when a field is missing or wrong. */
export function parseVideo(input: unknown): VideoRequest | null {
  if (typeof input !== "object" || input === null) return null;
  const { names, message, occasion, date, time, city, glow } = input as Record<string, unknown>;
  const who = line(names, LIMITS.names);
  const words = line(message, LIMITS.message);
  if (
    !who ||
    !words ||
    !isDate(date) ||
    typeof time !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  )
    return null;
  if (!has(OCCASIONS, occasion) || !has(CITIES, city)) return null;
  if (glow !== "auto" && glow !== "none" && !has(CONSTELLATIONS, glow)) return null;
  return { names: who, message: words, occasion, date, time, city, glow };
}
