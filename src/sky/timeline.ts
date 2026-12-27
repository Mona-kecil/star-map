// The video's running order: which skies it stops on, when, and how the sky turns between them. No DOM.
import { MakeTime, SiderealTime } from "astronomy-engine";
import { CITIES, type ConstellationId, instant, type MomentId, type Night, type VideoRequest } from "../lib/video";
import { observe, type Vec3 } from "./observe";

/** Seconds. A video of one past night and nothing after it has a longer rewind, and no travel. */
const SECONDS = { opening: 1.3, rewind: 4.8, stay: 2.5, travel: 1.7, finale: 4.5 };
const SOLO = { rewind: 8, finale: 4.7 };

const FAVOURITES: ConstellationId[] = ["Ori", "Sco", "Cru", "Leo", "Tau", "Gem", "Peg", "Sgr", "Cen"];
const TAU = 2 * Math.PI;
const mod = (value: number, size: number) => ((value % size) + size) % size;
export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const ease = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);

/** What is left of a rotation once the turn around the pole is taken out: the change of latitude, mostly. */
type Tilt = { axis: Vec3; angle: number };
type Sky = NonNullable<ReturnType<typeof observe>>;

export type Stop = {
  /** Seconds into the video when the sky arrives here, and when it leaves or the video ends. */
  start: number;
  end: number;
  /** Null for the closing "malam ini", which is not one of the request's nights. */
  moment: MomentId | null;
  night: Pick<Night, "date" | "time" | "city">;
  sky: Sky;
  /** The constellation that glows. */
  pick: ConstellationId | null;
  /**
   * How the sky gets here: it starts turned by `spin` radians around the pole and ends at 0.
   * Positive runs time backward, negative forward.
   */
  spin: number;
  tilt: Tilt | null;
};

export type Timeline = {
  /** Seconds of "malam ini" before the sky starts to move. */
  opening: number;
  duration: number;
  /** When the video was made, in UTC milliseconds. */
  now: number;
  /** One per night, oldest first, plus tonight when there is no "ketemu_lagi". A lone past night is the only stop. */
  stops: Stop[];
};

const siderealAngle = (sky: Sky, city: Night["city"]) =>
  (SiderealTime(MakeTime(sky.utc)) * 15 + CITIES[city].lon) * (Math.PI / 180);

const AXES: Vec3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/** The rotation that, applied to `to` turned by `spin`, gives `from`. */
function tiltBetween(from: Sky, to: Sky, spin: number): Tilt | null {
  const a = AXES.map((v) => from.horizontal(v));
  const b = AXES.map((v) => to.horizontal(v, spin));
  const q = (i: 0 | 1 | 2, j: 0 | 1 | 2) => a[0]![i] * b[0]![j] + a[1]![i] * b[1]![j] + a[2]![i] * b[2]![j];
  const angle = Math.acos(clamp((q(0, 0) + q(1, 1) + q(2, 2) - 1) / 2, -1, 1));
  if (angle < 1e-6) return null;
  const k = 1 / (2 * Math.sin(angle));
  return { axis: [k * (q(2, 1) - q(1, 2)), k * (q(0, 2) - q(2, 0)), k * (q(1, 0) - q(0, 1))], angle };
}

function rotate(v: Vec3, [x, y, z]: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const along = (x * v[0] + y * v[1] + z * v[2]) * (1 - c);
  return [
    v[0] * c + (y * v[2] - z * v[1]) * s + x * along,
    v[1] * c + (z * v[0] - x * v[2]) * s + y * along,
    v[2] * c + (x * v[1] - y * v[0]) * s + z * along,
  ];
}

/** Each night's constellation. "auto" avoids one that another stop already lights, when another is up. */
function picks(stops: { glow: Night["glow"]; up: ConstellationId[] }[]): (ConstellationId | null)[] {
  const asked = stops.map(({ glow, up }) => (glow !== "auto" && glow !== "none" && up.includes(glow) ? glow : null));
  const used = new Set(asked);
  return stops.map(({ glow, up }, i) => {
    if (glow === "none") return null;
    const own = asked[i];
    if (own) return own;
    const good = [...FAVOURITES.filter((id) => up.includes(id)), ...up];
    const pick = good.find((id) => !used.has(id)) ?? good[0] ?? null;
    used.add(pick);
    return pick;
  });
}

/** The running order for a request, or null while a date is unusable. */
export function timeline({ nights }: VideoRequest, now = new Date()): Timeline | null {
  const sorted = [...nights].sort((a, b) => instant(a) - instant(b));
  const last = sorted.at(-1);
  if (!last) return null;
  const places: { moment: MomentId | null; night: Stop["night"]; glow: Night["glow"] }[] = sorted.map(
    ({ moment, glow, ...night }) => ({ moment, night, glow }),
  );
  const reunion = last.moment === "ketemu_lagi";
  const solo = sorted.length === 1 && !reunion;
  if (!solo && !reunion) {
    // Tonight at 20:00, on the calendar of the city of the last night.
    const date = new Date(+now + CITIES[last.city].utc * 3_600_000).toISOString().slice(0, 10);
    const glow = sorted.every((night) => night.glow === "none") ? "none" : "auto";
    places.push({ moment: null, night: { date, time: "20:00", city: last.city }, glow });
  }

  const skies: Sky[] = [];
  for (const { night } of places) {
    const sky = observe(night);
    if (!sky) return null;
    skies.push(sky);
  }
  const lit = picks(places.map(({ glow }, i) => ({ glow, up: skies[i]!.up })));

  let clock = SECONDS.opening;
  const stops = places.map(({ moment, night }, i): Stop => {
    const sky = skies[i]!;
    const start = clock + (i ? SECONDS.travel : solo ? SOLO.rewind : SECONDS.rewind);
    const end = start + (i < places.length - 1 ? SECONDS.stay : solo ? SOLO.finale : SECONDS.finale);
    clock = end;

    let spin: number;
    let tilt: Tilt | null = null;
    if (i === 0) {
      // The rewind starts on the sky as it is now, one whole turn before the difference in sidereal time.
      const gap = mod(SiderealTime(MakeTime(now)) - SiderealTime(MakeTime(sky.utc)), 24);
      spin = (1 + gap / 24) * TAU;
    } else {
      let ahead = mod(siderealAngle(sky, night.city) - siderealAngle(skies[i - 1]!, places[i - 1]!.night.city), TAU);
      // Too short a turn would not read as travelling.
      if (ahead < TAU / 4) ahead += TAU;
      spin = -ahead;
      tilt = tiltBetween(skies[i - 1]!, sky, spin);
    }
    return { start, end, moment, night, sky, pick: lit[i]!, spin, tilt };
  });

  return { opening: SECONDS.opening, duration: clock, now: +now, stops };
}

/** The turning sky at `t` seconds. */
export function skyAt({ opening, stops }: Timeline, t: number) {
  let index = stops.findIndex((stop) => t <= stop.end);
  if (index < 0) index = stops.length - 1;
  const stop = stops[index]!;
  const departure = index ? stops[index - 1]!.end : opening;
  const progress = ease(clamp((t - departure) / (stop.start - departure)));
  const left = 1 - progress;
  const spin = stop.spin * left;
  const { tilt } = stop;
  const horizontal = (v: Vec3): Vec3 => {
    const h = stop.sky.horizontal(v, spin);
    return tilt && left > 0 ? rotate(h, tilt.axis, tilt.angle * left) : h;
  };
  return {
    /** The stop the sky is at, or on its way to. */
    index,
    departure,
    progress,
    moving: t > departure && t < stop.start,
    /** Radians of turning still ahead in the whole video. Its change per frame is the speed of the sky. */
    remaining: stops.slice(index + 1).reduce((sum, later) => sum + later.spin, spin),
    horizontal,
  };
}
