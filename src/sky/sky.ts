// Draws the 1080x1920 video: tonight's sky turning back to the first night, then on through the others.
import { Illumination, Body, MakeTime } from "astronomy-engine";
import { CONSTELLATIONS, type ConstellationId, MOMENTS, type VideoRequest } from "../lib/video";
import { FIGURES, figure, isNamed, STARS, type Vec3 } from "./observe";
import { clamp, ease, skyAt, type Stop, type Timeline, timeline } from "./timeline";

const W = 1080;
const H = 1920;
const CX = 540;
const CY = 715;
const R = 480;

const INK = "#eef0ff";
const SOFT = "#aab0dc";
const WARM = "#ffc48c";
const NIGHT = "#080e26";
const SERIF = '"Young Serif",Georgia,serif';
const SANS = '"Instrument Sans",system-ui,sans-serif';

/** Seconds from a stop's start to the beginning and end of each fade in. A negative number starts before arrival. */
type Span = readonly [number, number];
const FINALE = { sky: [-0.5, 1.1], caption: [0, 0.9], when: [0.5, 1.4], message: [1.4, 2.4] } as const;
const STAY = { sky: [-0.35, 0.55], caption: [0, 0.5], when: [0.25, 0.75] } as const;
/** And from a stop's end, for the ones that are left again. The settled picture is taken before they begin. */
const LEAVE = { sky: [-0.45, 0], text: [-0.4, -0.05], settled: -0.5 } as const;
/** The running year, from departure and before arrival. The first leg comes out of "malam ini". */
const COUNTER = { first: { in: [-0.3, 0.3], out: [-0.6, 0] }, later: { in: [0, 0.4], out: [-0.45, 0] } } as const;
const OPENING = { title: [-0.6, 0], lines: [-0.6, 0.5] } as const;

const PLANETS = [
  ["Mercury", "Merkurius"],
  ["Venus", "Venus"],
  ["Mars", "Mars"],
  ["Jupiter", "Jupiter"],
  ["Saturn", "Saturnus"],
] as const;

const fade = (t: number, at: number, [from, to]: Span) => ease(clamp((t - (at + from)) / (at + to - (at + from))));
/** Looking up, so north is at the top and east is on the left. */
const project = (h: Vec3): [number, number] => [CX + (R * h[1]) / (1 + h[2]), CY - (R * h[0]) / (1 + h[2])];

/** Everything about one stop that stays the same from frame to frame. */
function dress({ sky, night, moment, pick, start, end }: Stop) {
  const { locate } = sky;
  return {
    start,
    end,
    moment,
    pick,
    /** The constellations that are up, for the menu. */
    up: sky.up,
    horizontal: sky.horizontal,
    moon: locate("Moon"),
    sun: locate("Sun"),
    lit: Illumination(Body.Moon, MakeTime(sky.utc)).phase_fraction,
    planets: PLANETS.map(([body, name]) => ({ name, at: locate(body) })),
    caption: moment ? MOMENTS[moment] : "malam ini",
    date: new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
      Date.UTC(sky.year, sky.month - 1, sky.day),
    ),
    place: `${night.city}, jam ${(night.time || "20:00").replace(":", ".")} ${{ 7: "WIB", 8: "WITA", 9: "WIT" }[sky.offset]}`,
  };
}
type Dressed = ReturnType<typeof dress>;

/** Everything about one request that stays the same from frame to frame. */
function compose(request: VideoRequest) {
  const line: Timeline | null = timeline(request);
  if (!line) return null;
  return {
    line,
    duration: line.duration,
    stops: line.stops.map(dress),
    names: request.names,
    message: request.message,
  };
}
type Scene = ReturnType<typeof compose> & object;

/** Fonts must be in before the first frame, or the canvas falls back to Georgia. */
export const fontsReady = () =>
  Promise.all([document.fonts.load('40px "Young Serif"'), document.fonts.load('40px "Instrument Sans"')]).catch(
    () => [],
  );

export function createSky(canvas: HTMLCanvasElement, { watermark = false } = {}) {
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const background = g.createLinearGradient(0, 0, 0, H);
  background.addColorStop(0, "#0a1130");
  background.addColorStop(0.62, "#161d4a");
  background.addColorStop(0.86, "#3a2f62");
  background.addColorStop(1, "#7a4c6c");

  let scene: Scene | null = null;
  let previous: ([number, number] | null)[] = [];
  let last: number | null = null;
  let raf = 0;

  const text = (s: string, y: number, size: number, family: string, color: string, alpha = 1) => {
    if (alpha <= 0 || !s) return;
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.textAlign = "center";
    do g.font = `${size}px ${family}`;
    while (g.measureText(s).width > 930 && (size -= 2) > 20);
    g.fillText(s, CX, y);
    g.globalAlpha = 1;
  };
  const circle = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  /** Text with a night-coloured edge, so lines behind it do not cut through. */
  const halo = (s: string, x: number, y: number, color: string) => {
    g.strokeStyle = NIGHT;
    g.lineWidth = 9;
    g.strokeText(s, x, y);
    g.fillStyle = color;
    g.fillText(s, x, y);
  };
  const trace = (horizontal: (v: Vec3) => Vec3, line: Vec3[]) => {
    let drawing = false;
    g.beginPath();
    for (const point of line) {
      const h = horizontal(point);
      if (h[2] < -0.5) {
        drawing = false;
        continue;
      }
      const at = project(h);
      if (drawing) g.lineTo(...at);
      else g.moveTo(...at);
      drawing = true;
    }
  };

  /** Constellation names, each nudged until it fits inside the circle and hits nothing. */
  function names(m: Dressed, alpha: number) {
    g.globalAlpha = alpha;
    g.textAlign = "center";
    const used = [m.moon, ...m.planets.map((p) => p.at)]
      .filter((h) => h[2] > 0.02)
      .map((h) => {
        const [x, y] = project(h);
        return { x: x + (x > CX + R * 0.5 ? -55 : 55), y, w: 85, h: 26 };
      });
    for (const point of figure(m.pick)?.points ?? []) circle(...project(m.horizontal(point)), 6, "#fff3e2");

    const ids = Object.keys(CONSTELLATIONS) as ConstellationId[];
    for (const id of m.pick ? [m.pick, ...ids.filter((i) => i !== m.pick)] : ids) {
      const c = figure(id);
      if (!c) continue;
      const mid = m.horizontal(c.mid);
      const length = Math.hypot(...mid);
      const h: Vec3 = [mid[0] / length, mid[1] / length, mid[2] / length];
      const hot = id === m.pick;
      if (h[2] < 0.12) continue;
      g.font = hot ? `35px ${SERIF}` : `22px ${SANS}`;
      const label = hot ? CONSTELLATIONS[id] : CONSTELLATIONS[id].replace(/ \(.*/, "");
      const w = g.measureText(label).width / 2 + 8;
      const tall = hot ? 25 : 15;
      const [x0, y0] = project(h);
      for (const dy of hot ? [95, -95, 125, -125, 0] : [0, 30, -30, 58, -58]) {
        const y = y0 + dy;
        const limit = Math.sqrt(Math.max(0, (R - 14) ** 2 - (y - CY) ** 2)) - w;
        if (limit < 0) continue;
        const x = CX + clamp(x0 - CX, -limit, limit);
        if (Math.abs(x - x0) > (hot ? 200 : 40)) continue;
        if (used.some((u) => Math.abs(u.x - x) < u.w + w && Math.abs(u.y - y) < u.h + tall)) continue;
        used.push({ x, y, w, h: tall });
        halo(label, x, y, hot ? WARM : SOFT);
        break;
      }
    }
  }

  /** Planets, and the Moon with its real phase turned toward the Sun. */
  function bodies(m: Dressed, alpha: number) {
    g.globalAlpha = alpha;
    g.font = `29px ${SERIF}`;
    const side = (x: number) => (x > CX + R * 0.5 ? -1 : 1);
    const label = (s: string, x: number, y: number, offset: number, color: string) => {
      g.textAlign = side(x) < 0 ? "right" : "left";
      halo(s, x + side(x) * offset, y, color);
    };
    for (const { name, at } of m.planets) {
      if (at[2] <= 0.02) continue;
      const [x, y] = project(at);
      circle(x, y, 7, WARM);
      label(name, x, y, 18, WARM);
    }
    const { moon, sun, lit } = m;
    if (moon[2] <= 0.02) return;
    const [x, y] = project(moon);
    const dot = moon[0] * sun[0] + moon[1] * sun[1] + moon[2] * sun[2];
    const toward = (i: 0 | 1 | 2) => moon[i] + 0.01 * (sun[i] - dot * moon[i]);
    const [qx, qy] = project([toward(0), toward(1), toward(2)]);
    const r = 22;
    g.save();
    g.translate(x, y);
    g.rotate(Math.atan2(qy - y, qx - x));
    circle(0, 0, r, "#2b3466");
    g.fillStyle = "#fff6e6";
    g.beginPath();
    g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
    g.ellipse(0, 0, Math.abs(2 * lit - 1) * r, r, 0, Math.PI / 2, -Math.PI / 2, lit < 0.5);
    g.fill();
    g.restore();
    label("Bulan", x, y, 35, "#fff6e6");
  }

  function frame(t: number) {
    const m = scene;
    if (!m) return;
    const { opening, now } = m.line;
    const { index, departure, progress, moving, remaining, horizontal } = skyAt(m.line, t);
    const stop = m.stops[index] as Dressed;
    const finale = index === m.stops.length - 1;
    const enter = finale ? FINALE : STAY;
    /** How much of this stop shows: faded in on arrival, and out again unless the video ends here. */
    const shown = (span: Span, leave: Span) => fade(t, stop.start, span) * (finale ? 1 : 1 - fade(t, stop.end, leave));
    const step = moving && last !== null ? Math.abs(remaining - last) : 0;
    const on = shown(enter.sky, LEAVE.sky);
    last = remaining;

    g.fillStyle = background;
    g.beginPath();
    g.rect(0, 0, W, H);
    // A whole turn the other way round, or part of the circle would be filled too.
    g.arc(CX, CY, R, 2 * Math.PI, 0, true);
    g.fill();
    g.save();
    g.beginPath();
    g.arc(CX, CY, R, 0, 7);
    g.clip();
    g.textBaseline = "middle";
    g.lineCap = g.lineJoin = "round";
    g.fillStyle = NIGHT;
    g.globalAlpha = moving ? clamp(1 - step * 24, 0.1, 1) : 1;
    g.fillRect(CX - R, CY - R, 2 * R, 2 * R);
    g.globalAlpha = 1;

    const lineAlpha = Math.max(1 - fade(t, opening, OPENING.lines), on);
    if (lineAlpha > 0)
      for (const c of FIGURES)
        for (const line of c.lines) {
          trace(horizontal, line);
          g.strokeStyle = `rgba(170,176,220,${(isNamed(c.id) ? 0.5 : 0.24) * lineAlpha})`;
          g.lineWidth = 1.6;
          g.stroke();
          if (c.id === stop.pick && on > 0) {
            g.save();
            g.globalAlpha = on;
            g.shadowColor = WARM;
            g.shadowBlur = 24;
            g.strokeStyle = WARM;
            g.lineWidth = 4;
            g.stroke();
            g.restore();
          }
        }

    for (const [i, star] of STARS.entries()) {
      const h = horizontal(star.at);
      if (h[2] <= -0.02) {
        previous[i] = null;
        continue;
      }
      const at = project(h);
      const before = previous[i];
      g.globalAlpha = star.alpha;
      // While the sky turns fast, bright stars leave a trail.
      if (step > 0.002 && before && star.mag < 5.2) {
        g.strokeStyle = star.color;
        g.lineWidth = star.radius * 1.3;
        g.beginPath();
        g.moveTo(...before);
        g.lineTo(...at);
        g.stroke();
      } else circle(...at, star.radius, star.color);
      previous[i] = at;
    }
    if (on > 0) {
      bodies(stop, on);
      names(stop, on);
    }
    g.restore();
    g.globalAlpha = 1;
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(CX, CY, R, 0, 7);
    g.stroke();

    text("malam ini", 1420, 84, SERIF, INK, 1 - fade(t, opening, OPENING.title));
    const from = index ? +(m.line.stops[index - 1] as Stop).sky.utc : now;
    const to = +(m.line.stops[index] as Stop).sky.utc;
    const at = new Date(from + (to - from) * progress);
    const near = Math.abs(to - from) < 9e10;
    const counter = index ? COUNTER.later : COUNTER.first;
    text(
      near ? at.toLocaleDateString("id-ID", { month: "long", year: "numeric" }) : String(at.getFullYear()),
      1420,
      near ? 112 : 168,
      SERIF,
      INK,
      fade(t, departure, counter.in) * (1 - fade(t, stop.start, counter.out)),
    );
    const caption = shown(enter.caption, LEAVE.text);
    const when = shown(enter.when, LEAVE.text);
    // A stop on the way has its caption where the last one has the names.
    if (finale) {
      text(stop.caption, 1300, 38, SANS, SOFT, caption);
      text(m.names, 1415, 96, SERIF, INK, caption);
    } else text(stop.caption, 1415, 72, SERIF, INK, caption);
    text(stop.date, 1525, 44, SANS, INK, when);
    text(stop.place, 1585, 32, SANS, SOFT, when);
    if (finale) text(m.message, 1735, 44, SERIF, WARM, fade(t, stop.start, FINALE.message));

    if (watermark) {
      g.save();
      g.translate(CX, CY);
      g.rotate(-0.42);
      g.globalAlpha = 0.15;
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.font = `600 110px ${SANS}`;
      for (const y of [-250, 0, 250]) g.fillText("contoh", 0, y);
      g.restore();
      g.globalAlpha = 1;
    }
  }

  const reset = () => {
    cancelAnimationFrame(raf);
    previous = [];
    last = null;
  };
  /** Seconds into the video where stop `index` has fully arrived. The last stop's is the last frame. */
  const settled = (index: number) => {
    const stop = scene?.stops[index];
    return !stop || index === scene!.stops.length - 1 ? (scene?.duration ?? 0) : stop.end + LEAVE.settled;
  };

  return {
    canvas,
    /** Seconds of video for the current request, 0 before the first. */
    get duration() {
      return scene?.duration ?? 0;
    },
    /** Takes a new request. Keeps the last good one and returns null while a date is unusable. */
    set(request: VideoRequest) {
      const next = compose(request);
      if (next) scene = next;
      return next;
    },
    /** One stop as a picture, by its place in the scene's `stops`. With no argument, the last frame. */
    still(index = (scene?.stops.length ?? 0) - 1) {
      reset();
      frame(settled(index));
    },
    first() {
      reset();
      frame(0);
    },
    /** Where the glowing constellation of a stop sits on the canvas. The last stop by default. */
    spot(index = (scene?.stops.length ?? 0) - 1): [number, number] {
      const stop = scene?.stops[index];
      const c = figure(stop?.pick ?? null);
      if (!stop || !c) return [CX, CY];
      const mid = stop.horizontal(c.mid);
      const length = Math.hypot(...mid);
      return project([mid[0] / length, mid[1] / length, mid[2] / length]);
    },
    play(done?: () => void) {
      reset();
      let start = 0;
      const tick = (now: number) => {
        start ||= now;
        const t = (now - start) / 1000;
        const end = scene?.duration ?? 0;
        frame(Math.min(t, end));
        if (t < end) raf = requestAnimationFrame(tick);
        else done?.();
      };
      raf = requestAnimationFrame(tick);
    },
    stop: reset,
  };
}
