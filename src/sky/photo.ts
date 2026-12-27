// A photo of one stop's sky, framed around its constellation. Every photo in the video and on the page is one of these.
import type { ConstellationId } from "../lib/video";
import { FIGURES, figure, isNamed, STARS, type Vec3 } from "./observe";

/** What a photo needs from a stop of the scene. */
export type Shot = {
  horizontal: (v: Vec3) => Vec3;
  moon: Vec3;
  sun: Vec3;
  /** How much of the moon is lit, 0 to 1. */
  lit: number;
  pick: ConstellationId | null;
};

export const DARK = "#0c1450";
const BLUE = "#3558c8";
const MOON = "#fff6e0";
const GLOW = "#ffe08a";

/** The photo is taller than a slot on the strip, which shows this much of its middle. */
export const PHOTO = { width: 920, height: 1040, slot: 690 } as const;
const CX = PHOTO.width / 2;
const CY = PHOTO.height / 2;

const unit = ([x, y, z]: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};
/** Looking up, on a sky whose horizon is a circle of radius 1. North is at the top and east on the left. */
export const flat = (h: Vec3) => [h[1] / (1 + h[2]), -h[0] / (1 + h[2])] as const;

export function paintSky(g: CanvasRenderingContext2D, width: number, height: number) {
  const sky = g.createRadialGradient(width / 2, height * 0.4, 0, width / 2, height / 2, height * 0.75);
  sky.addColorStop(0, BLUE);
  sky.addColorStop(1, DARK);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);
}

export function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}

/** Strokes a constellation line, lifting the pen below the horizon. */
export function trace(g: CanvasRenderingContext2D, line: Vec3[], at: (v: Vec3) => readonly [number, number] | null) {
  let drawing = false;
  g.beginPath();
  for (const point of line) {
    const spot = at(point);
    if (!spot) drawing = false;
    else if (drawing) g.lineTo(...spot);
    else {
      g.moveTo(...spot);
      drawing = true;
    }
  }
  g.stroke();
}

/** The moon with its real phase. The lit side faces the sun. */
export function paintMoon(
  g: CanvasRenderingContext2D,
  { moon, sun, lit }: Pick<Shot, "moon" | "sun" | "lit">,
  r: number,
  at: (h: Vec3) => readonly [number, number],
) {
  if (moon[2] < 0.03) return;
  const [x, y] = at(moon);
  // A small step from the moon towards the sun, along the sky.
  const along = moon[0] * sun[0] + moon[1] * sun[1] + moon[2] * sun[2];
  const step = (axis: 0 | 1 | 2) => moon[axis] + 0.01 * (sun[axis] - along * moon[axis]);
  const [sx, sy] = at([step(0), step(1), step(2)]);
  g.save();
  g.translate(x, y);
  g.rotate(Math.atan2(sy - y, sx - x));
  dot(g, 0, 0, r, "#22317c");
  g.fillStyle = MOON;
  g.shadowColor = MOON;
  g.shadowBlur = r * 0.7;
  g.beginPath();
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  g.ellipse(0, 0, Math.abs(2 * lit - 1) * r, r, 0, Math.PI / 2, -Math.PI / 2, lit < 0.5);
  g.fill();
  g.restore();
}

export function takePhoto(shot: Shot) {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO.width;
  canvas.height = PHOTO.height;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const { horizontal, pick } = shot;
  const glowing = figure(pick);

  /** The horizon's radius. A small constellation is zoomed in on, a wide one still fits in a slot. */
  let reach: number = PHOTO.width;
  let dx = 0;
  let dy = 0;
  if (glowing) {
    const [x, y] = flat(unit(horizontal(glowing.mid)));
    const spread = Math.max(
      ...glowing.points.map((v) => {
        const [px, py] = flat(horizontal(v));
        return Math.hypot(px - x, py - y);
      }),
    );
    reach = Math.min(2500, Math.max(800, (0.36 * PHOTO.slot) / spread));
    // Far enough to frame the constellation, not so far that the photo leaves the sky.
    const pull = Math.min(1, (1 - 300 / reach) / (Math.hypot(x, y) || 1));
    dx = -x * reach * pull;
    dy = -y * reach * pull;
  }
  const at = (h: Vec3): [number, number] => {
    const [x, y] = flat(h);
    return [CX + x * reach + dx, CY + y * reach + dy];
  };
  const above = (v: Vec3) => {
    const h = horizontal(v);
    return h[2] < -0.4 ? null : at(h);
  };

  paintSky(g, PHOTO.width, PHOTO.height);
  g.lineCap = g.lineJoin = "round";
  g.lineWidth = 2.6;
  for (const { id, lines } of FIGURES) {
    g.strokeStyle = `rgba(214,224,255,${isNamed(id) ? 0.4 : 0.14})`;
    for (const line of lines) trace(g, line, above);
  }
  if (glowing) {
    g.save();
    g.strokeStyle = g.shadowColor = GLOW;
    g.shadowBlur = 34;
    g.lineWidth = 9;
    for (const line of glowing.lines) trace(g, line, above);
    g.restore();
  }
  for (const star of STARS) {
    const h = horizontal(star.at);
    if (h[2] < -0.02) continue;
    g.globalAlpha = star.alpha;
    dot(g, ...at(h), star.radius * 1.7, star.color);
  }
  g.globalAlpha = 1;
  for (const point of glowing?.points ?? []) dot(g, ...at(horizontal(point)), 11, "#fffaf0");
  paintMoon(g, shot, 46, at);
  return canvas;
}

/** Fills a box with the middle of a photo, and prints the date in its corner the way an old digicam does. */
export function placePhoto(
  g: CanvasRenderingContext2D,
  photo: HTMLCanvasElement,
  stamp: string,
  [x, y, width, height]: readonly [number, number, number, number],
) {
  const scale = Math.max(width / PHOTO.width, height / PHOTO.height);
  const sw = width / scale;
  const sh = height / scale;
  g.drawImage(photo, (PHOTO.width - sw) / 2, (PHOTO.height - sh) / 2, sw, sh, x, y, width, height);
  g.save();
  g.font = `${width * 0.085}px ${STAMP}`;
  g.textAlign = "right";
  g.textBaseline = "alphabetic";
  g.fillStyle = "#ffa54d";
  g.shadowColor = "#ff5a00";
  g.shadowBlur = width * 0.02;
  g.fillText(stamp, x + width * 0.955, y + height - width * 0.045);
  g.restore();
}
const STAMP = "DotGothic16,monospace";
