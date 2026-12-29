// Shared domain model for nights, cities, drafts and video requests.
import { Body, Illumination, MoonPhase } from "astronomy-engine";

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

export const WHO = {
  aku: { label: "Buat aku", pronoun: "kamu" },
  ibu: { label: "Buat Ibu", pronoun: "Ibu" },
  ayah: { label: "Buat Ayah", pronoun: "Ayah" },
  pasangan: { label: "Buat pasangan", pronoun: "dia" },
  teman: { label: "Buat teman", pronoun: "dia" },
} as const satisfies Record<string, { label: string; pronoun: string }>;
export type WhoId = keyof typeof WHO;

export const SURE_MODES = ["tanggal", "bulan", "tahun"] as const;
export type Sure = (typeof SURE_MODES)[number];

/** Constellations that get a name. */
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

export type PickNight = {
  id: string;
  caption: string;
  sure: Sure;
  date: string;
  city: CityName;
  note: string;
  hour?: string;
  soft?: boolean;
};

export type DraftState = {
  who: WhoId;
  born: string;
  city: CityName;
  page: number;
  picks: PickNight[];
  title: string;
  message: string;
};

export type StoryNight = {
  date: string;
  time: string;
  city: CityName;
  moment: string;
  note?: string;
  /** Present when only the year is remembered ("sekitar 1998"): hides the Moon. */
  about?: string;
  /** Present when a month is remembered: animates the Moon across `date..until`. */
  until?: string;
  /** Present for a hard night: softens the music and darkens the lake with the Moon. */
  soft?: boolean;
  glow: ConstellationId | "auto" | "none";
};

export type StoryRequest = {
  who: string;
  born: string;
  names: string;
  message: string;
  nights: StoryNight[];
};

export const LIMITS = { title: 24, message: 48, caption: 38, note: 44, firstYear: 1920 } as const;
export const PRICE = 67_000;

const has = <T extends object>(table: T, key: unknown): key is keyof T =>
  typeof key === "string" && Object.hasOwn(table, key);

export const isCity = (value: unknown): value is CityName => has(CITIES, value);
export const isWho = (value: unknown): value is WhoId => has(WHO, value);
export const isSure = (value: unknown): value is Sure =>
  typeof value === "string" && (SURE_MODES as readonly string[]).includes(value);
export const isTime = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export const isDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(+day) && day.toISOString().startsWith(value) && day.getUTCFullYear() >= LIMITS.firstYear;
};

/** The real moment of a night, in UTC milliseconds. */
export const instant = ({ date, time, city }: Pick<StoryNight, "date" | "time" | "city">) =>
  Date.parse(`${date}T${time}:00+0${CITIES[city].utc}:00`);

export const nightDate = (date: string, city: CityName, hour = "20:00") =>
  new Date(instant({ date, time: isTime(hour) ? hour : "20:00", city }));

export const formatDateId = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", ...options }).format(new Date(`${date}T12:00:00Z`));

export function moonPhaseId(date: Date): { fraction: number; label: string } {
  const fraction = Illumination(Body.Moon, date).phase_fraction;
  const angle = MoonPhase(date);
  let label: string;
  if (fraction > 0.985) label = "purnama";
  else if (fraction < 0.03) label = "bulan baru, langitnya gelap";
  else if (angle < 180) {
    if (fraction < 0.45) label = "sabit yang lagi tumbuh";
    else if (fraction < 0.55) label = "setengah";
    else if (fraction < 0.9) label = "bulannya makin bulat";
    else label = "hampir purnama";
  } else if (fraction < 0.45) label = "sabit tipis menjelang pagi";
  else if (fraction < 0.55) label = "setengah";
  else if (fraction < 0.9) label = "bulannya mulai mengecil";
  else label = "baru lewat purnama";
  return { fraction, label };
}

export const blankDraft = (who: WhoId = "aku"): DraftState => ({
  who,
  born: "",
  city: "Jakarta",
  page: 0,
  picks: [],
  title: "",
  message: "",
});

const clip = (value: unknown, max: number) => (typeof value === "string" ? [...value].slice(0, max).join("") : "");

function parsePick(input: unknown, fallbackCity: CityName): PickNight | null {
  if (typeof input !== "object" || input === null) return null;
  const raw = input as Record<string, unknown>;
  if (typeof raw["id"] !== "string" || !raw["id"] || !isSure(raw["sure"]) || !isDate(raw["date"])) return null;
  const pick: PickNight = {
    id: raw["id"],
    caption: clip(raw["caption"], LIMITS.caption),
    sure: raw["sure"],
    date: raw["date"],
    city: isCity(raw["city"]) ? raw["city"] : fallbackCity,
    note: clip(raw["note"], LIMITS.note),
  };
  if (isTime(raw["hour"])) pick.hour = raw["hour"];
  if (raw["soft"] === true) pick.soft = true;
  return pick;
}

/** Parses untrusted browser storage into a valid DraftState. */
export function parseDraft(input: unknown, fallbackWho: WhoId = "aku"): DraftState {
  const base = blankDraft(fallbackWho);
  if (typeof input !== "object" || input === null) return base;
  const raw = input as Record<string, unknown>;
  const city = isCity(raw["city"]) ? raw["city"] : base.city;
  const picks: PickNight[] = [];
  if (Array.isArray(raw["picks"])) {
    for (const item of raw["picks"]) {
      const parsed = parsePick(item, city);
      if (parsed && !picks.some((other) => other.id === parsed.id)) picks.push(parsed);
    }
  }
  return {
    who: isWho(raw["who"]) ? raw["who"] : base.who,
    born: isDate(raw["born"]) ? raw["born"] : "",
    city,
    page: typeof raw["page"] === "number" && Number.isInteger(raw["page"]) && raw["page"] >= 0 ? raw["page"] : 0,
    picks,
    title: clip(raw["title"], LIMITS.title),
    message: clip(raw["message"], LIMITS.message),
  };
}

export const defaultTitle = (who: WhoId) => WHO[who].label;
export const defaultMessage = (who: WhoId) =>
  who === "aku" ? "makasih udah bertahan sejauh ini" : "makasih udah jadi langitku";

export const hasUsableBirth = (born: string, now = new Date()) =>
  isDate(born) && born < now.toISOString().slice(0, 10);

/** Turns a browser draft into the StoryRequest the sky engine renders, or null when birth date is missing/invalid. */
export function draftToRequest(draft: DraftState, now = new Date()): StoryRequest | null {
  const today = now.toISOString().slice(0, 10);
  if (!hasUsableBirth(draft.born, now)) return null;
  const pronoun = WHO[draft.who].pronoun;
  const me = draft.who === "aku";
  const birth = nightDate(draft.born, draft.city);
  const birthNight: StoryNight = {
    date: draft.born,
    time: "20:00",
    city: draft.city,
    moment: me ? "malam aku lahir" : `malam ${pronoun} lahir`,
    note: `${formatDateId(draft.born, { weekday: "long" })} malam, ${moonPhaseId(birth).label}`,
    glow: "auto",
  };

  const extra = [...draft.picks]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((pick): StoryNight => {
      const base: StoryNight = {
        date: pick.date,
        time: pick.hour ?? "20:00",
        city: pick.city,
        moment: pick.caption.trim() || "malam itu",
        note: pick.note.trim(),
        glow: "auto",
        ...(pick.soft ? { soft: true } : {}),
      };
      if (pick.sure === "tahun") return { ...base, about: `sekitar ${pick.date.slice(0, 4)}` };
      if (pick.sure === "bulan") {
        const [year = 2000, month = 1] = pick.date.split("-").map(Number);
        const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
        const monthStart = `${pick.date.slice(0, 7)}-01`;
        return {
          ...base,
          date: monthStart < draft.born ? draft.born : monthStart,
          until: monthEnd > today ? today : monthEnd,
        };
      }
      return base;
    });

  return {
    who: pronoun,
    born: draft.born,
    names: draft.title.trim() || defaultTitle(draft.who),
    message: draft.message.trim() || defaultMessage(draft.who),
    nights: [birthNight, ...extra],
  };
}
