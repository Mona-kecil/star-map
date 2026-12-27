// Draws the 1080x1920 video: tonight's sky turning back to the moment in the request.
import { Illumination, Body, MakeTime, SiderealTime } from "astronomy-engine";
import { CONSTELLATIONS, type ConstellationId, OCCASIONS, type VideoRequest } from "../lib/video";
import { FIGURES, figure, isNamed, observe, STARS, type Vec3 } from "./observe";

const W = 1080;
const H = 1920;
const CX = 540;
const CY = 715;
const R = 480;
const T0 = 1.3;
const T1 = 9.3;
/** Seconds of video. */
export const END = 14;

const INK = "#eef0ff";
const SOFT = "#aab0dc";
const WARM = "#ffc48c";
const NIGHT = "#080e26";
const SERIF = '"Young Serif",Georgia,serif';
const SANS = '"Instrument Sans",system-ui,sans-serif';

const FAVOURITES: ConstellationId[] = ["Ori", "Sco", "Cru", "Leo", "Tau", "Gem", "Peg", "Sgr", "Cen"];
const PLANETS = [
  ["Mercury", "Merkurius"],
  ["Venus", "Venus"],
  ["Mars", "Mars"],
  ["Jupiter", "Jupiter"],
  ["Saturn", "Saturnus"],
] as const;

const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const ease = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);
const fade = (t: number, from: number, to: number) => ease(clamp((t - from) / (to - from)));
/** Looking up, so north is at the top and east is on the left. */
const project = (h: Vec3): [number, number] => [CX + (R * h[1]) / (1 + h[2]), CY - (R * h[0]) / (1 + h[2])];

/** Everything about one request that stays the same from frame to frame. */
function compose(request: VideoRequest) {
  const sky = observe(request);
  if (!sky) return null;
  const { glow, city } = request;
  const now = new Date();
  const gap = (((SiderealTime(MakeTime(now)) - SiderealTime(MakeTime(sky.utc))) % 24) + 24) % 24;
  /** The constellation that glows. */
  const pick: ConstellationId | null =
    glow === "none"
      ? null
      : glow !== "auto" && sky.up.includes(glow)
        ? glow
        : (FAVOURITES.find((id) => sky.up.includes(id)) ?? sky.up[0] ?? null);
  return {
    horizontal: sky.horizontal,
    up: sky.up,
    utc: +sky.utc,
    now: +now,
    pick,
    spin: (1 + gap / 24) * 2 * Math.PI,
    moon: sky.locate("Moon"),
    sun: sky.locate("Sun"),
    lit: Illumination(Body.Moon, MakeTime(sky.utc)).phase_fraction,
    planets: PLANETS.map(([body, name]) => ({ name, at: sky.locate(body) })),
    occasion: OCCASIONS[request.occasion],
    names: request.names,
    message: request.message,
    date: new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
      Date.UTC(sky.year, sky.month - 1, sky.day),
    ),
    place: `${city}, jam ${(request.time || "20:00").replace(":", ".")} ${{ 7: "WIB", 8: "WITA", 9: "WIT" }[sky.offset]}`,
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
  let lastSpin = -1;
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
  const trace = (m: Scene, line: Vec3[], spin: number) => {
    let drawing = false;
    g.beginPath();
    for (const point of line) {
      const h = m.horizontal(point, spin);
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
  function names(m: Scene, alpha: number) {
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
  function bodies(m: Scene, alpha: number) {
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
    const e = ease(clamp((t - T0) / (T1 - T0)));
    const spin = m.spin * (1 - e);
    const moving = t > T0 && t < T1;
    const step = moving && lastSpin >= 0 ? Math.abs(spin - lastSpin) : 0;
    const on = fade(t, T1 - 0.5, T1 + 1.1);
    lastSpin = spin;

    g.fillStyle = background;
    g.beginPath();
    g.rect(0, 0, W, H);
    g.arc(CX, CY, R, 0, 7, true);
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

    const lineAlpha = Math.max(1 - fade(t, T0 - 0.6, T0 + 0.5), on);
    if (lineAlpha > 0)
      for (const c of FIGURES)
        for (const line of c.lines) {
          trace(m, line, spin);
          g.strokeStyle = `rgba(170,176,220,${(isNamed(c.id) ? 0.5 : 0.24) * lineAlpha})`;
          g.lineWidth = 1.6;
          g.stroke();
          if (c.id === m.pick && on > 0) {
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
      const h = m.horizontal(star.at, spin);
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
      bodies(m, on);
      names(m, on);
    }
    g.restore();
    g.globalAlpha = 1;
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(CX, CY, R, 0, 7);
    g.stroke();

    text("malam ini", 1420, 84, SERIF, INK, 1 - fade(t, T0 - 0.6, T0));
    const at = new Date(m.now - (m.now - m.utc) * e);
    const near = m.now - m.utc < 9e10;
    text(
      near ? at.toLocaleDateString("id-ID", { month: "long", year: "numeric" }) : String(at.getFullYear()),
      1420,
      near ? 112 : 168,
      SERIF,
      INK,
      fade(t, T0 - 0.3, T0 + 0.3) * (1 - fade(t, T1 - 0.6, T1)),
    );
    text(m.occasion, 1300, 38, SANS, SOFT, fade(t, T1, T1 + 0.9));
    text(m.names, 1415, 96, SERIF, INK, fade(t, T1, T1 + 0.9));
    text(m.date, 1525, 44, SANS, INK, fade(t, T1 + 0.5, T1 + 1.4));
    text(m.place, 1585, 32, SANS, SOFT, fade(t, T1 + 0.5, T1 + 1.4));
    text(m.message, 1735, 44, SERIF, WARM, fade(t, T1 + 1.4, T1 + 2.4));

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
    lastSpin = -1;
  };

  return {
    canvas,
    /** Takes a new request. Keeps the last good one and returns null while the date is unusable. */
    set(request: VideoRequest) {
      const next = compose(request);
      if (next) scene = next;
      return next;
    },
    /** The last frame, as a picture. */
    still() {
      reset();
      frame(END);
    },
    first() {
      reset();
      frame(0);
    },
    /** Where the glowing constellation sits on the canvas. */
    spot(): [number, number] {
      const c = figure(scene?.pick ?? null);
      if (!scene || !c) return [CX, CY];
      const mid = scene.horizontal(c.mid);
      const length = Math.hypot(...mid);
      return project([mid[0] / length, mid[1] / length, mid[2] / length]);
    },
    play(done?: () => void) {
      reset();
      let start = 0;
      const tick = (now: number) => {
        start ||= now;
        const t = (now - start) / 1000;
        frame(Math.min(t, END));
        if (t < END) raf = requestAnimationFrame(tick);
        else done?.();
      };
      raf = requestAnimationFrame(tick);
    },
    stop: reset,
  };
}
