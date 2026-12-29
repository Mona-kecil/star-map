// The star that has kept someone company: a bright one that was up on as many of their nights as possible,
// and whose light tonight set off while they were alive. Everything here is true or it is not shown.
import { CITIES, type StoryNight } from "../lib/video";
import { observe, unit, type Vec3 } from "./observe";

/** Bright stars near enough for their light to be younger than a person. Distance in light-years. */
const NEAR: [name: string, ra: number, dec: number, years: number][] = [
  ["Sirius", 101.287, -16.716, 8.6],
  ["Procyon", 114.825, 5.225, 11.5],
  ["Altair", 297.696, 8.868, 16.7],
  ["Vega", 279.234, 38.784, 25],
  ["Fomalhaut", 344.413, -29.622, 25.1],
  ["Pollux", 116.329, 28.026, 33.8],
  ["Arcturus", 213.915, 19.182, 36.7],
  ["Capella", 79.172, 45.998, 42.9],
  ["Aldebaran", 68.98, 16.509, 66],
  ["Regulus", 152.093, 11.967, 79],
];
const YEAR = 365.25 * 86_400_000;

export type Companion = { name: string; at: Vec3; line: string; nights: number };

export function companion(
  nights: Pick<StoryNight, "date" | "time" | "city">[],
  born: string | undefined,
  now: Date,
  who = "aku",
): Companion | null {
  const last = nights.at(-1);
  if (!born || !last) return null;
  const date = new Date(+now + CITIES[last.city].utc * 3_600_000).toISOString().slice(0, 10);
  const tonight = observe({ date, time: "20:00", city: last.city });
  const birth = new Date(`${born}T12:00:00Z`);
  if (Number.isNaN(+birth)) return null;
  let best: Companion | null = null;
  for (const [name, ra, dec, years] of NEAR) {
    const at = unit(ra, dec);
    if (!tonight || tonight.horizontal(at)[2] < 0.2) continue;
    const left = new Date(+now - years * YEAR);
    // Half a year of margin, so the distance's own uncertainty can never make the age wrong at the start.
    if (+left - +birth < YEAR / 2) continue;
    const count = nights.filter((night) => (observe(night)?.horizontal(at)[2] ?? -1) > 0.05).length;
    if (best && best.nights >= count) continue;
    const age = Math.floor((+left - +birth) / YEAR);
    best = {
      name,
      at,
      nights: count,
      line: `cahaya ${name} malam ini berangkat tahun ${left.getUTCFullYear()}, waktu ${who} umur ${age}`,
    };
  }
  return best;
}
