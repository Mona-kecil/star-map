// Draws the 1080x1920 video: a photobox where the sky spins back to each night, gets snapped, and comes out on strips.
import { Body, Illumination, MakeTime } from "astronomy-engine";
import { CONSTELLATIONS, MOMENTS, type VideoRequest } from "../lib/video";
import {
  BUBBLE,
  BUTTER,
  context,
  paintCurtain,
  PLAIN,
  printStrip,
  sheet,
  sticker,
  type StickerId,
  WINE,
} from "./booth";
import { FIGURES, isNamed, STARS, type Vec3 } from "./observe";
import { dot, flat, paintMoon, paintSky, PHOTO, placePhoto, takePhoto, trace } from "./photo";
import { clamp, ease, skyAt, type Stop, type Timeline, timeline } from "./timeline";

const W = 1080;
const H = 1920;
/** The booth's window, where the sky turns. A fresh photo fills it exactly. */
const WINDOW = { x: 80, y: 118, width: PHOTO.width, height: PHOTO.height } as const;
/** The horizon's radius. The corners of the window are just inside it. */
const REACH = 705;
/** Where the photos wait until the strips are printed. */
const SLOT = { y: 1500, width: 168, height: 126, gap: 26 } as const;

/** Seconds after the sky arrives at a stop. The settled picture is safely between the flash and the exit. */
const SNAP = 0.75;
const FLASH = 0.6;
/** And before it leaves: the photo drops into its slot. */
const EXIT = 0.42;
/** Seconds after the last stop ends. */
const PRINT = { clear: 0.35, drop: [0.2, 1.35], stickers: 1.35, message: [1.7, 2.3] } as const;
/** How far left and right the two copies hang, by the number of photos. */
const SPREAD: Record<number, number> = { 2: 70, 3: 185, 4: 236 };

const fade = (t: number, from: number, to: number) => ease(clamp((t - from) / (to - from)));
const mix = (from: number, to: number, p: number) => from + (to - from) * p;
/** Shoots a little past its end and settles back. */
const bounce = (p: number) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;

const longDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Photos are the slow part and most edits change one night at most, so the last ones are kept. */
const album = new Map<string, HTMLCanvasElement>();

/** Everything about one stop that stays the same from frame to frame. */
function dress({ sky, night, moment, pick, start, end }: Stop) {
  const { locate, year, month, day } = sky;
  const shot = {
    horizontal: sky.horizontal,
    moon: locate("Moon"),
    sun: locate("Sun"),
    lit: Illumination(Body.Moon, MakeTime(sky.utc)).phase_fraction,
    pick,
  };
  const key = [+sky.utc, night.city, pick].join();
  const photo = album.get(key) ?? takePhoto(shot);
  album.delete(key);
  album.set(key, photo);
  for (const old of album.keys()) if (album.size > 12) album.delete(old);
  return {
    ...shot,
    start,
    end,
    moment,
    photo,
    /** The constellations that are up, for the menu. */
    up: sky.up,
    caption: moment ? MOMENTS[moment] : "malam ini",
    date: longDate.format(Date.UTC(year, month - 1, day)),
    /** The way an old digicam prints it. */
    stamp: `${day}  ${month}  '${String(year).slice(2)}`,
    place: `${night.city}, jam ${(night.time || "20:00").replace(":", ".")} ${{ 7: "WIB", 8: "WITA", 9: "WIT" }[sky.offset]}`,
  };
}

/** Everything about one request that stays the same from frame to frame. */
function compose(request: VideoRequest) {
  const line: Timeline | null = timeline(request);
  if (!line) return null;
  return { line, duration: line.duration, stops: line.stops.map(dress), request };
}
type Scene = ReturnType<typeof compose> & object;

/** Fonts must be in before the first frame, or the canvas falls back to a system font. */
export const fontsReady = () =>
  Promise.all(
    ['40px "Bagel Fat One"', "40px DotGothic16", "600 40px Figtree"].map((font) => document.fonts.load(font)),
  ).catch(() => []);

export function createSky(canvas: HTMLCanvasElement, { watermark = false } = {}) {
  canvas.width = W;
  canvas.height = H;
  const g = context(canvas);
  const curtain = paintCurtain(W, H);
  /** The sky has its own canvas, so star trails can build up from frame to frame. */
  const pane = sheet(WINDOW.width, WINDOW.height);
  const p = context(pane);
  const night = sheet(WINDOW.width, WINDOW.height);
  paintSky(context(night), night.width, night.height);

  let scene: Scene | null = null;
  /** Printed when first needed, because most edits only show the page's own strips. */
  let strip: HTMLCanvasElement | null = null;
  let previous: ([number, number] | null)[] = [];
  let last: number | null = null;
  let raf = 0;

  /** Bubble letters with a hard shadow, shrunk until they fit. */
  const bubble = (s: string, y: number, size: number, alpha: number, color = "#fff") => {
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    do g.font = `${size}px ${BUBBLE}`;
    while (g.measureText(s).width > 940 && (size -= 2) > 20);
    g.fillStyle = WINE;
    g.fillText(s, W / 2, y + size * 0.075);
    g.fillStyle = color;
    g.fillText(s, W / 2, y);
    g.restore();
  };
  const small = (s: string, y: number, alpha: number) => {
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = "#fff";
    g.font = `600 42px ${PLAIN}`;
    g.fillText(s, W / 2, y);
    g.restore();
  };

  const at = (h: Vec3): [number, number] => {
    const [x, y] = flat(h);
    return [WINDOW.width / 2 + x * REACH, WINDOW.height / 2 + y * REACH];
  };

  /** The turning sky. `lines` is how much of the constellations shows. */
  function turn({ horizontal, moving, remaining }: ReturnType<typeof skyAt>, lines: number) {
    const step = moving && last !== null ? Math.abs(remaining - last) : 0;
    last = remaining;
    p.globalAlpha = moving ? clamp(1 - step * 24, 0.1, 1) : 1;
    p.drawImage(night, 0, 0);
    p.globalAlpha = 1;
    p.lineCap = p.lineJoin = "round";
    if (lines > 0) {
      p.lineWidth = 2.2;
      for (const figure of FIGURES) {
        p.strokeStyle = `rgba(214,224,255,${(isNamed(figure.id) ? 0.5 : 0.22) * lines})`;
        for (const line of figure.lines)
          trace(p, line, (v) => {
            const h = horizontal(v);
            return h[2] < -0.5 ? null : at(h);
          });
      }
    }
    for (const [i, star] of STARS.entries()) {
      const h = horizontal(star.at);
      if (h[2] <= -0.02) {
        previous[i] = null;
        continue;
      }
      const spot = at(h);
      const before = previous[i];
      p.globalAlpha = star.alpha;
      // While the sky turns fast, bright stars leave a trail.
      if (step > 0.002 && before && star.mag < 5.2) {
        p.strokeStyle = star.color;
        p.lineWidth = star.radius * 1.7;
        p.beginPath();
        p.moveTo(...before);
        p.lineTo(...spot);
        p.stroke();
      } else dot(p, ...spot, star.radius * 1.25, star.color);
      previous[i] = spot;
    }
    p.globalAlpha = 1;
  }

  /** A picture on white photo paper. */
  const paper = (x: number, y: number, width: number, height: number, edge: number) => {
    g.save();
    g.shadowColor = "rgba(58,2,16,.6)";
    g.shadowBlur = edge * 2;
    g.shadowOffsetY = edge * 0.8;
    g.fillStyle = "#fffdfb";
    g.fillRect(x - edge, y - edge, width + 2 * edge, height + 2 * edge);
    g.restore();
  };

  function drawBooth(m: Scene, t: number) {
    const { opening, now, stops: legs } = m.line;
    const sky = skyAt(m.line, t);
    const { index, departure, progress } = sky;
    const stop = m.stops[index]!;
    const since = t - stop.start;
    const snapped = since >= SNAP;
    const leaving = fade(t, stop.end - EXIT, stop.end);

    turn(sky, Math.max(1 - fade(t, opening - 0.6, opening + 0.3), fade(t, stop.start - 0.4, stop.start + 0.3)));
    if (t >= stop.start) paintMoon(p, stop, 34, at);
    paper(WINDOW.x, WINDOW.y, WINDOW.width, WINDOW.height, 24);
    g.drawImage(pane, WINDOW.x, WINDOW.y);

    const count = m.stops.length;
    const first = (W - count * SLOT.width - (count - 1) * SLOT.gap) / 2;
    const slot = (i: number) => [first + i * (SLOT.width + SLOT.gap), SLOT.y, SLOT.width, SLOT.height] as const;
    m.stops.forEach(({ photo, stamp }, i) => {
      const box = slot(i);
      if (i < index) {
        paper(...box, 8);
        placePhoto(g, photo, stamp, box);
        return;
      }
      g.save();
      g.strokeStyle = "rgba(255,255,255,.75)";
      g.lineWidth = 4;
      g.setLineDash([14, 11]);
      g.strokeRect(...box);
      g.restore();
    });

    if (snapped) {
      const from = [WINDOW.x, WINDOW.y, WINDOW.width, WINDOW.height] as const;
      const to = slot(index);
      const box = [0, 1, 2, 3].map((i) => mix(from[i]!, to[i]!, leaving)) as [number, number, number, number];
      g.save();
      g.translate(box[0] + box[2] / 2, box[1] + box[3] / 2);
      g.rotate(-0.12 * Math.sin(leaving * Math.PI));
      g.translate(-box[0] - box[2] / 2, -box[1] - box[3] / 2);
      paper(...box, mix(24, 8, leaving));
      placePhoto(g, stop.photo, stop.stamp, box);
      g.restore();
      if (stop.pick)
        tag(CONSTELLATIONS[stop.pick], bounce(clamp((since - SNAP - 0.25) / 0.35)) * (1 - fade(leaving, 0, 0.3)));
    }

    sticker(g, "star", 1000, 150, 150, 0.22);
    sticker(g, "heart", 84, 1130, 140, -0.2);

    bubble("malam ini", 1345, 132, 1 - fade(t, opening - 0.3, opening));
    // The date runs backward on the first leg and forward on the others.
    const begin = index ? +legs[index - 1]!.sky.utc : now;
    const finish = +legs[index]!.sky.utc;
    const date = new Date(begin + (finish - begin) * progress);
    const near = Math.abs(finish - begin) < 9e10;
    bubble(
      near ? date.toLocaleDateString("id-ID", { month: "long", year: "numeric" }) : String(date.getFullYear()),
      near ? 1350 : 1385,
      near ? 128 : 220,
      fade(t, departure, departure + 0.3) * (1 - fade(t, stop.start - 0.45, stop.start - 0.1)),
      BUTTER,
    );
    const words = fade(t, stop.start - 0.1, stop.start + 0.3) * (1 - leaving);
    bubble(stop.caption, 1330, 112, words);
    small(`${stop.date}, ${stop.place.split(",")[0]}`, 1412, words);

    // The whole booth lights up.
    const flash = snapped ? 0.96 * (1 - clamp((since - SNAP) / FLASH)) ** 2 : 0;
    if (flash > 0) {
      g.fillStyle = `rgba(255,255,255,${flash})`;
      g.fillRect(0, 0, W, H);
    }
  }

  /** The constellation's name on a yellow label, stuck to the corner of the photo. */
  function tag(name: string, scale: number) {
    if (scale <= 0) return;
    g.save();
    g.translate(110, 186);
    g.rotate(-0.06);
    g.scale(scale, scale);
    g.font = `46px ${BUBBLE}`;
    const width = g.measureText(name).width + 68;
    g.shadowColor = "rgba(58,2,16,.5)";
    g.shadowBlur = 14;
    g.shadowOffsetY = 6;
    g.fillStyle = BUTTER;
    g.beginPath();
    g.roundRect(-34, -44, width, 88, 44);
    g.fill();
    g.shadowColor = "transparent";
    g.fillStyle = "#2b0a14";
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillText(name, 0, 3);
    g.restore();
  }

  /** The strip with its shadow, printed once. */
  function printed({ stops, request, line }: Scene) {
    if (strip) return strip;
    const made = longDate.format(line.now + 7 * 3_600_000);
    const print = printStrip(stops, request.names, `Sky Rewind, ${made}`, request.frame);
    strip = sheet(print.width + 120, print.height + 120);
    const s = context(strip);
    s.shadowColor = "rgba(40,0,12,.7)";
    s.shadowBlur = 46;
    s.shadowOffsetY = 22;
    s.drawImage(print, 60, 60);
    return strip;
  }

  function drawStrips(m: Scene, t: number) {
    const paper = printed(m);
    const count = m.stops.length;
    const spread = SPREAD[count] ?? 236;
    const middle = 790;
    const [from, to] = PRINT.drop;
    // The two copies, the one behind first.
    for (const [side, delay] of [
      [1, 0.14],
      [-1, 0],
    ] as const) {
      const drop = bounce(clamp((t - from - delay) / (to - from)));
      if (t < from + delay) continue;
      g.save();
      g.translate(W / 2 + side * spread, mix(-paper.height, middle, drop));
      g.rotate(side * mix(0.02, 0.075, drop));
      g.drawImage(paper, -paper.width / 2, -paper.height / 2);
      g.restore();
    }
    const mother = m.request.template === "ibu";
    const stuck: [StickerId, number, number, number, number][] = [
      [mother ? "flower" : "star", 965, 150, 176, 0.25],
      count === 4 ? ["smile", 545, 830, 128, 0.1] : ["heart", 92, 420, 116, -0.3],
      [mother ? "flower" : "heart", 104, 1300, 186, -0.25],
      ["spark", 985, 1180, 120, 0],
    ];
    stuck.forEach(([id, x, y, size, turn], i) => {
      const pop = clamp((t - PRINT.stickers - i * 0.13) / 0.3);
      sticker(g, id, x, y, size * (pop ? bounce(pop) : 0), turn);
    });

    const alpha = fade(t, ...PRINT.message);
    const { message } = m.request;
    // A long message goes on two lines, broken as near the middle as the words allow.
    const spaces = [...message.matchAll(/ /g)].map((space) => space.index);
    const half = message.length / 2;
    const cut = spaces.sort((a, b) => Math.abs(a - half) - Math.abs(b - half))[0];
    if (message.length > 24 && cut !== undefined) {
      bubble(message.slice(0, cut), 1672, 74, alpha, BUTTER);
      bubble(message.slice(cut + 1), 1760, 74, alpha, BUTTER);
    } else bubble(message, 1716, 88, alpha, BUTTER);
  }

  function frame(t: number) {
    const m = scene;
    if (!m) return;
    const end = m.stops.at(-1)!.end;
    g.globalAlpha = 1;
    g.drawImage(curtain, 0, 0);
    if (t < end + PRINT.clear) {
      g.save();
      if (t > end) g.globalAlpha = 1 - (t - end) / PRINT.clear;
      if (t <= end) drawBooth(m, t);
      else {
        paper(WINDOW.x, WINDOW.y, WINDOW.width, WINDOW.height, 24);
        g.drawImage(pane, WINDOW.x, WINDOW.y);
      }
      g.restore();
    }
    if (t > end) drawStrips(m, t - end);

    if (watermark) {
      g.save();
      g.translate(W / 2, 700);
      g.rotate(-0.42);
      g.globalAlpha = 0.34;
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.font = `150px ${BUBBLE}`;
      for (const y of [-430, -140, 150, 440]) g.fillText("contoh", 0, y);
      g.restore();
    }
  }

  const reset = () => {
    cancelAnimationFrame(raf);
    previous = [];
    last = null;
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
      if (next) {
        scene = next;
        strip = null;
      }
      return next;
    },
    /** The finished strips, or the video at some second. */
    still(t = scene?.duration ?? 0) {
      reset();
      frame(t);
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
  };
}
