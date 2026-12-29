// Where things are in the sky for one place and moment. No DOM, so it runs in tests.
import { Body, Equator, MakeTime, Observer, RotateVector, Rotation_EQJ_HOR, Vector } from "astronomy-engine";
import data from "../data/sky.json";
import { CITIES, CONSTELLATIONS, type ConstellationId, type StoryNight } from "../lib/video";

/** A unit vector. J2000 equatorial going in, horizontal (north, west, zenith) coming out. */
export type Vec3 = readonly [number, number, number];
/** The parts of a night that decide what the sky looks like. */
export type Moment = Pick<StoryNight, "date" | "time" | "city">;
export type Target = "Sun" | "Moon" | "Mercury" | "Venus" | "Mars" | "Jupiter" | "Saturn" | { ra: number; dec: number };

const RAD = Math.PI / 180;
export const unit = (ra: number, dec: number): Vec3 => [
  Math.cos(dec * RAD) * Math.cos(ra * RAD),
  Math.cos(dec * RAD) * Math.sin(ra * RAD),
  Math.sin(dec * RAD),
];

type Data = {
  stars: [ra: number, dec: number, mag: number, bv: number][];
  constellations: [id: string, lines: [ra: number, dec: number][][]][];
};
const { stars, constellations } = data as unknown as Data;

export const STARS = stars.map(([ra, dec, mag, bv]) => ({
  at: unit(ra, dec),
  mag,
  bv,
  radius: Math.max(0.9, 7.4 * Math.pow(10, -0.115 * (mag + 1.4))),
  alpha: Math.min(1, Math.max(0.35, 1.15 - mag * 0.13)),
  color: bv < 0 ? "#cfdcff" : bv < 0.5 ? "#f5f7ff" : bv < 1 ? "#fff1dc" : "#ffd2a8",
}));

export const FIGURES = constellations.map(([id, raw]) => {
  const lines = raw.map((line) => line.map(([ra, dec]) => unit(ra, dec)));
  const points = lines.flat();
  const mean = (axis: 0 | 1 | 2) => points.reduce((sum, point) => sum + point[axis], 0) / points.length;
  return { id, lines, points, mid: [mean(0), mean(1), mean(2)] as Vec3 };
});

export const isNamed = (id: string): id is ConstellationId => Object.hasOwn(CONSTELLATIONS, id);
export const figure = (id: ConstellationId | null) => FIGURES.find((f) => f.id === id);

/** The observer at that moment, or null while the date is missing or out of range. */
export function observe({ date, time, city }: Moment) {
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  const [hour = 20, minute = 0] = (time || "20:00").split(":").map(Number);
  if (!(year >= 1920 && year <= 2100 && month && day)) return null;

  const { lat, lon, utc: offset } = CITIES[city];
  const utc = new Date(Date.UTC(year, month - 1, day, hour - offset, minute));
  const t = MakeTime(utc);
  const observer = new Observer(lat, lon, 10);
  const rotation = Rotation_EQJ_HOR(t, observer);
  const column = (x: number, y: number, z: number) => RotateVector(rotation, new Vector(x, y, z, t));
  const cx = column(1, 0, 0);
  const cy = column(0, 1, 0);
  const cz = column(0, 0, 1);

  /** Equatorial to horizontal, with the sky turned by `spin` radians around the pole. */
  const horizontal = (v: Vec3, spin = 0): Vec3 => {
    const c = Math.cos(spin);
    const s = Math.sin(spin);
    const x = v[0] * c + v[1] * s;
    const y = v[1] * c - v[0] * s;
    const z = v[2];
    return [cx.x * x + cy.x * y + cz.x * z, cx.y * x + cy.y * y + cz.y * z, cx.z * x + cy.z * y + cz.z * z];
  };
  const locate = (target: Target): Vec3 => {
    if (typeof target !== "string") return horizontal(unit(target.ra, target.dec));
    const equator = Equator(Body[target], t, observer, false, true);
    return horizontal(unit(equator.ra * 15, equator.dec));
  };
  const up = (Object.keys(CONSTELLATIONS) as ConstellationId[]).filter((id) =>
    figure(id)?.points.every((point) => horizontal(point)[2] > 0.03),
  );

  return { year, month, day, offset, utc, horizontal, locate, up };
}

/** Altitude and azimuth in degrees, azimuth counted from north through east. */
export function position(moment: Moment, target: Target): { altitude: number; azimuth: number } | null {
  const sky = observe(moment);
  if (!sky) return null;
  const [north, west, zenith] = sky.locate(target);
  return { altitude: Math.asin(zenith) / RAD, azimuth: (Math.atan2(-west, north) / RAD + 360) % 360 };
}

/** The constellations the menu offers: named, and every star of the figure above the horizon. */
export const constellationsUp = (moment: Moment): ConstellationId[] => observe(moment)?.up ?? [];
