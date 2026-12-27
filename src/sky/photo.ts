// One stop of the video as a small square photo, for the polaroids on the landing page.
import type { ConstellationId } from "../lib/video";
import { FIGURES, figure, isNamed, STARS, type Vec3 } from "./observe";

/** What a photo needs from a stop of the scene that `createSky().set()` returns. */
type Shot = {
  horizontal: (v: Vec3) => Vec3;
  moon: Vec3;
  sun: Vec3;
  /** How much of the moon is lit, 0 to 1. */
  lit: number;
  pick: ConstellationId | null;
};

const DARK = "#142152";
const MOON = "#fff6e0";
const GLOW = "#ffd98a";

const unit = ([x, y, z]: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};

/** Draws into a square canvas, with the glowing constellation near the middle. */
export function drawPhoto(canvas: HTMLCanvasElement, { horizontal, moon, sun, lit, pick }: Shot) {
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const size = canvas.width;
  const half = size / 2;
  const k = size / 530;
  const glowing = figure(pick);
  /** On a sky whose horizon is a circle of radius 1. */
  const flat = (h: Vec3) => [h[1] / (1 + h[2]), -h[0] / (1 + h[2])] as const;

  /** The horizon's radius. A small constellation is zoomed in on, a wide one still fits. */
  let reach = size;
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
    reach = Math.min(2 * size, Math.max(0.9 * size, (0.33 * size) / spread));
    // Far enough to frame the constellation, not so far that the photo leaves the sky.
    const pull = Math.min(1, (1 - (0.6 * half) / reach) / (Math.hypot(x, y) || 1));
    dx = -x * reach * pull;
    dy = -y * reach * pull;
  }
  const at = (h: Vec3): [number, number] => {
    const [x, y] = flat(h);
    return [half + x * reach + dx, half + y * reach + dy];
  };
  const dot = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const trace = (line: Vec3[]) => {
    let drawing = false;
    g.beginPath();
    for (const point of line) {
      const h = horizontal(point);
      if (h[2] < -0.4) {
        drawing = false;
        continue;
      }
      if (drawing) g.lineTo(...at(h));
      else g.moveTo(...at(h));
      drawing = true;
    }
    g.stroke();
  };

  const sky = g.createRadialGradient(half, size * 0.35, 0, half, half, size * 0.85);
  sky.addColorStop(0, "#2c4390");
  sky.addColorStop(1, "#0c1238");
  g.globalAlpha = 1;
  g.fillStyle = sky;
  g.fillRect(0, 0, size, size);

  g.lineCap = g.lineJoin = "round";
  g.lineWidth = 1.7 * k;
  for (const { id, lines } of FIGURES) {
    g.strokeStyle = `rgba(200,212,255,${isNamed(id) ? 0.42 : 0.15})`;
    lines.forEach(trace);
  }
  if (glowing) {
    g.save();
    g.strokeStyle = g.shadowColor = GLOW;
    g.shadowBlur = 26 * k;
    g.lineWidth = 4.2 * k;
    glowing.lines.forEach(trace);
    g.restore();
  }
  for (const star of STARS) {
    const h = horizontal(star.at);
    if (h[2] < -0.02) continue;
    g.globalAlpha = star.alpha;
    dot(...at(h), star.radius * k, star.color);
  }
  g.globalAlpha = 1;
  for (const point of glowing?.points ?? []) dot(...at(horizontal(point)), 5.5 * k, "#fff3e2");

  if (moon[2] < 0.03) return;
  const [x, y] = at(moon);
  // The lit side faces the sun, so step a little way from the moon towards it.
  const along = moon[0] * sun[0] + moon[1] * sun[1] + moon[2] * sun[2];
  const step = (axis: 0 | 1 | 2) => moon[axis] + 0.01 * (sun[axis] - along * moon[axis]);
  const [sx, sy] = at([step(0), step(1), step(2)]);
  const r = 25 * k;
  g.save();
  g.translate(x, y);
  g.rotate(Math.atan2(sy - y, sx - x));
  dot(0, 0, r, DARK);
  g.strokeStyle = g.fillStyle = MOON;
  g.lineWidth = 1.5 * k;
  g.stroke();
  g.beginPath();
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  g.ellipse(0, 0, Math.abs(2 * lit - 1) * r, r, 0, Math.PI / 2, -Math.PI / 2, lit < 0.5);
  g.fill();
  g.restore();
}
