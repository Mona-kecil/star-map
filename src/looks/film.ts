import { figure, observe, STARS, unit, type Vec3 } from "../sky/observe";
import type { CityName, ConstellationId } from "../lib/video";

/** One photo. `scene` picks its colours and its made-up rooftops. The stars are where they really were. */
export type Snap = { date: string; time: string; city: CityName; pick: ConstellationId; scene: number };
const rng = (s: number) => () => (
  (s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) | 0),
  ((s ^ (s >>> 13)) >>> 0) / 4294967296
);
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
// top to bottom of the sky, the glow behind the roofs, the black of the roofs
const LOOKS = [
  { sky: ["#120d38", "#35256e", "#8a4a93", "#f08a8f", "#ffd0a0"], ink: "#150b24", leak: "#ff7a4d" }, // magrib
  { sky: ["#04142b", "#0a3350", "#1f6c80", "#7fbcae", "#f3e3ae"], ink: "#04141c", leak: "#ffd27a" }, // teal
  { sky: ["#0a0c2b", "#1d2160", "#433a92", "#8f6bc4", "#f2b4d6"], ink: "#0c0a24", leak: "#ff6fae" }, // ungu
  { sky: ["#0a1026", "#1c2a52", "#4b4a70", "#b8705c", "#ffb35e"], ink: "#120d16", leak: "#ff9340" }, // lampu kota
];
const hex = (h: string, a: number) =>
  h +
  Math.round(a * 255)
    .toString(16)
    .padStart(2, "0");
let grain: HTMLCanvasElement | undefined;
function noise() {
  if (grain) return grain;
  grain = document.createElement("canvas");
  grain.width = grain.height = 320;
  const g = grain.getContext("2d")!,
    d = g.createImageData(320, 320),
    r = rng(9);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = 128 + (r() + r() + r() - 1.5) * 110;
    d.data[i] = v + (r() - 0.5) * 40;
    d.data[i + 1] = v;
    d.data[i + 2] = v + (r() - 0.5) * 50;
    d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return grain;
}
function place(g: CanvasRenderingContext2D, k: number, W: number, H: number, ink: string, r: () => number) {
  const u = W / 100,
    lamp = (x: number, y: number, w: number, h: number) => {
      g.save();
      g.fillStyle = "#ffdf9a";
      g.shadowColor = "#ffab4a";
      g.shadowBlur = 5 * u;
      g.fillRect(x, y, w, h);
      g.restore();
      g.fillStyle = ink;
    };
  g.fillStyle = g.strokeStyle = ink;
  g.lineCap = "round";
  const leaf = (x: number, y: number, R: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 7,
        d = Math.sqrt(r()) * R;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, u * (0.8 + r() * 1.6), u * (0.5 + r()), r() * 3, 0, 7);
      g.fill();
    }
  };
  const roof = (x: number, w: number, y: number, rise: number) => {
    g.beginPath();
    g.moveTo(x - 2 * u, y);
    g.lineTo(x + w * 0.24, y - rise);
    g.lineTo(x + w * 0.76, y - rise);
    g.lineTo(x + w + 2 * u, y);
    g.lineTo(x + w - u, y);
    g.lineTo(x + w - u, H + 5);
    g.lineTo(x + u, H + 5);
    g.lineTo(x + u, y);
    g.fill();
  };
  const wire = (y1: number, y2: number, sag: number, w = 0.35) => {
    g.lineWidth = w * u;
    g.beginPath();
    g.moveTo(-5, y1);
    g.quadraticCurveTo(W / 2, Math.max(y1, y2) + sag, W + 5, y2);
    g.stroke();
  };
  if (k === 0) {
    // gang rumah, tiang listrik
    roof(-8 * u, 46 * u, H - 9 * u, 8 * u);
    roof(52 * u, 60 * u, H - 7 * u, 9 * u);
    g.fillRect(36 * u, H - 4 * u, 20 * u, 9 * u);
    lamp(12 * u, H - 5.5 * u, 4 * u, 3.6 * u);
    lamp(17 * u, H - 5.5 * u, 4 * u, 3.6 * u);
    g.fillRect(83 * u, H - 41 * u, 1.5 * u, 45 * u);
    g.fillRect(77 * u, H - 38 * u, 14 * u, 1 * u);
    g.fillRect(79 * u, H - 33 * u, 10 * u, 0.9 * u);
    wire(H - 27 * u, H - 41 * u, -1 * u);
    wire(H - 24 * u, H - 38 * u, 1 * u);
    wire(H - 21 * u, H - 33 * u, 2 * u);
    leaf(43 * u, H - 7 * u, 7 * u, 130);
  } else if (k === 1) {
    // kelapa
    for (const [x, h, s, b] of [
      [13, 36, 1, 4],
      [25, 25, 0.75, -2],
    ] as const) {
      g.lineWidth = 1.7 * u * s;
      g.beginPath();
      g.moveTo(x * u, H + 5);
      g.quadraticCurveTo((x + b) * u, H - h * 0.5 * u, x * u, H - h * u);
      g.stroke();
      for (let i = 0; i < 11; i++) {
        const a = -3.5 + i * 0.385 + (r() - 0.5) * 0.12,
          L = (13 + r() * 3) * u * s;
        const X = x * u,
          Y = H - h * u;
        for (let t = 0; t <= 1; t += 0.035) {
          const px = X + Math.cos(a) * L * t,
            py = Y + Math.sin(a) * L * t * 0.8 + t * t * L * 0.5;
          g.lineWidth = 0.45 * u * s;
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(px + Math.cos(a) * 1.8 * u * s, py + 2.9 * u * s * Math.sin(Math.PI * (0.12 + t * 0.8)));
          g.moveTo(px, py);
          g.lineTo(px + Math.cos(a) * 2.4 * u * s, py - 1.1 * u * s * (1 - t));
          g.stroke();
        }
      }
    }
    g.beginPath();
    g.moveTo(-5, H - 6 * u);
    g.bezierCurveTo(30 * u, H - 11 * u, 60 * u, H - 3 * u, W + 5, H - 8 * u);
    g.lineTo(W + 5, H + 5);
    g.lineTo(-5, H + 5);
    g.fill();
    leaf(88 * u, H - 8 * u, 10 * u, 180);
    leaf(70 * u, H - 6 * u, 6 * u, 90);
  } else if (k === 2) {
    // rooftop: toren, jemuran, antena
    g.fillRect(-5, H - 7 * u, W + 10, 12 * u);
    g.fillRect(70 * u, H - 25 * u, 16 * u, 14 * u);
    g.beginPath();
    g.ellipse(78 * u, H - 25 * u, 8 * u, 2.4 * u, 0, 0, 7);
    g.fill();
    for (const x of [71, 77.4, 84]) g.fillRect(x * u, H - 13 * u, 1.2 * u, 9 * u);
    g.fillRect(8 * u, H - 24 * u, 0.9 * u, 20 * u);
    g.fillRect(50 * u, H - 22 * u, 0.9 * u, 18 * u);
    g.lineWidth = 0.35 * u;
    g.beginPath();
    g.moveTo(8 * u, H - 23 * u);
    g.quadraticCurveTo(29 * u, H - 19 * u, 50 * u, H - 21.4 * u);
    g.stroke();
    for (const [x, w, h] of [
      [14, 8, 9],
      [24, 6, 7],
      [32, 9, 10],
      [43, 4, 6],
    ] as const) {
      g.beginPath();
      g.moveTo(x * u, H - 21 * u);
      g.lineTo((x + w) * u, H - 20.6 * u);
      g.lineTo((x + w - 0.6) * u, H - (21 - h) * u);
      g.lineTo((x + 0.7) * u, H - (20.6 - h) * u);
      g.fill();
    }
    g.lineWidth = 0.6 * u;
    g.beginPath();
    g.moveTo(94 * u, H);
    g.lineTo(94 * u, H - 33 * u);
    for (let i = 0; i < 4; i++) {
      g.moveTo((90 + i * 0.6) * u, H - (32 - i * 3) * u);
      g.lineTo((98 - i * 0.6) * u, H - (32 - i * 3) * u);
    }
    g.stroke();
  } else {
    // kota
    let x = -3;
    while (x < 103) {
      const w = 5 + r() * 9,
        h = 7 + r() * 17;
      g.fillRect(x * u, H - h * u, w * u, h * u + 5);
      if (h > 17) g.fillRect((x + w / 2) * u, H - (h + 5) * u, 0.4 * u, 6 * u);
      for (let a = 1; a < w - 1.5; a += 2)
        for (let b = 2; b < h - 1.5; b += 2.6)
          if (r() < 0.34) {
            g.fillStyle = r() < 0.7 ? "#ffd58a" : "#cfe6ff";
            g.globalAlpha = 0.5 + r() * 0.5;
            g.fillRect((x + a) * u, H - (h - b) * u, 0.95 * u, 1.2 * u);
            g.globalAlpha = 1;
            g.fillStyle = ink;
          }
      x += w + (r() < 0.3 ? 1.5 : -0.2);
    }
  }
}
const SEG = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcfgd"];
function stamp(g: CanvasRenderingContext2D, text: string, right: number, base: number, h: number) {
  const w = h * 0.52,
    gap = h * 0.24,
    t = h * 0.115;
  let x = right;
  g.save();
  g.lineWidth = t;
  g.lineCap = "round";
  g.strokeStyle = "#ffb060";
  g.shadowColor = "#ff4d00";
  g.shadowBlur = h * 0.35;
  for (const ch of [...text].reverse()) {
    if (ch === " ") {
      x -= w * 0.8;
      continue;
    }
    if (ch === "'") {
      x -= t;
      g.beginPath();
      g.moveTo(x, base - h);
      g.lineTo(x - t * 0.5, base - h * 0.78);
      g.stroke();
      x -= gap;
      continue;
    }
    x -= w;
    const m = base - h / 2,
      q = t * 0.75,
      P: Record<string, number[]> = {
        a: [q, -h, w - q, -h],
        b: [w, -h + q, w, -h / 2 - q],
        c: [w, -h / 2 + q, w, -q],
        d: [q, 0, w - q, 0],
        e: [0, -h / 2 + q, 0, -q],
        f: [0, -h + q, 0, -h / 2 - q],
        g: [q, m - base, w - q, m - base],
      };
    g.beginPath();
    for (const s of SEG[+ch]!) {
      const [a, b, c, d] = P[s] as [number, number, number, number];
      g.moveTo(x + a, base + b);
      g.lineTo(x + c, base + d);
    }
    g.stroke();
    x -= gap;
  }
  g.restore();
}
/** Where the sky lands on the print, centred on the constellation. */
function view(s: Snap, W: number, H: number) {
  const o = observe(s),
    fig = figure(s.pick);
  if (!o || !fig) throw new Error(`no sky for ${s.date} ${s.pick}`);
  const c = norm(o.horizontal(fig.mid)),
    U = norm([-c[2] * c[0], -c[2] * c[1], 1 - c[2] * c[2]]),
    R = cross(c, U);
  const flat = (v: Vec3): [number, number] => {
    const k = 1 + dot3(c, v);
    return [dot3(R, v) / k, dot3(U, v) / k];
  };
  const pts = fig.points.map((p) => flat(o.horizontal(p))),
    xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2,
    my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const S = Math.min(
    (W * 0.62) / (Math.max(...xs) - Math.min(...xs)),
    (H * 0.5) / (Math.max(...ys) - Math.min(...ys)),
    W * 2.6,
  );
  const at = (v: Vec3): [number, number] => {
    const [x, y] = flat(v);
    return [W / 2 + (x - mx) * S, H * 0.42 - (y - my) * S];
  };
  return { o, fig, c, at };
}
/** The photo itself, without the pen. */
export function film(canvas: HTMLCanvasElement, s: Snap) {
  const W = canvas.width,
    H = canvas.height,
    g = canvas.getContext("2d")!,
    L = LOOKS[s.scene]!,
    u = W / 100,
    r = rng(3 * 977 + s.scene * 31 + 5);
  const { o, c, at } = view(s, W, H);
  const sky = g.createLinearGradient(0, 0, 0, H);
  L.sky.forEach((k, i) => sky.addColorStop([0, 0.3, 0.6, 0.84, 1][i]!, k));
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // the real Milky Way's band, as soft dust
  g.save();
  g.globalCompositeOperation = "screen";
  const P = unit(192.86, 27.13),
    C = unit(266.4, -28.94),
    Q = cross(P, C);
  for (let i = 0; i < 420; i++) {
    const l = (r() * 2 - 1) * Math.PI,
      b = (r() + r() + r() - 1.5) * 0.17,
      k = Math.cos(b);
    const v: Vec3 = [0, 1, 2].map(
      (a) => k * Math.cos(l) * C[a]! + k * Math.sin(l) * Q[a]! + Math.sin(b) * P[a]!,
    ) as never;
    const h = o.horizontal(v);
    if (dot3(c, h) < 0.1) continue;
    const [x, y] = at(h);
    const q = (5 + r() * 17) * u;
    if (x < -q || x > W + q || y < -q || y > H + q) continue;
    const d = g.createRadialGradient(x, y, 0, x, y, q);
    d.addColorStop(0, hex(r() < 0.5 ? "#a9b8ff" : "#ffc6e2", 0.055 + 0.05 * Math.cos(l / 2)));
    d.addColorStop(1, "#0000");
    g.fillStyle = d;
    g.fillRect(x - q, y - q, 2 * q, 2 * q);
  }
  for (let i = 0; i < 520; i++) {
    const y = r() * r() * H * 0.95;
    g.globalAlpha = 0.12 + r() * 0.4 * (1 - y / H);
    g.fillStyle = "#e8ecff";
    const q = u * (0.1 + r() * 0.13);
    g.fillRect(r() * W, y, q * 1.6, q * 1.6);
  }
  g.globalAlpha = 1;
  for (const st of STARS) {
    const h = o.horizontal(st.at);
    if (dot3(c, h) < 0.1) continue;
    const [x, y] = at(h);
    if (x < -20 || x > W + 20 || y < -20 || y > H * 0.93) continue;
    const m = Math.max(0, 1 - st.mag / 5.6),
      q = u * (0.13 + 0.5 * m * m),
      fade = Math.max(0, Math.min(1, 1.25 - (y / H) * 1.15)) * (st.mag > 4.6 ? 0.55 : 1);
    g.globalAlpha = fade;
    if (m > 0.35) {
      const G = g.createRadialGradient(x, y, 0, x, y, q * 9);
      G.addColorStop(0, hex(st.color, 0.6));
      G.addColorStop(0.3, hex(st.color, 0.14));
      G.addColorStop(1, "#0000");
      g.fillStyle = G;
      g.fillRect(x - q * 9, y - q * 9, q * 18, q * 18);
    }
    g.fillStyle = m > 0.3 ? "#fff" : st.color;
    g.beginPath();
    g.arc(x, y, q, 0, 7);
    g.fill();
  }
  g.restore();
  // One blur over the finished scenery. A filter on the main canvas would blur every leaf on its own, which takes seconds.
  const scenery = document.createElement("canvas");
  scenery.width = W;
  scenery.height = H;
  place(scenery.getContext("2d")!, s.scene, W, H, L.ink, r);
  g.save();
  g.filter = `blur(${W / 1100}px)`;
  g.drawImage(scenery, 0, 0);
  g.restore();
  // light leak, vignette, grain
  g.save();
  g.globalCompositeOperation = "screen";
  const side = s.scene % 2 ? W * 1.02 : -W * 0.02;
  const lk = g.createRadialGradient(side, H * 0.3, 0, side, H * 0.3, W * 0.42);
  lk.addColorStop(0, hex(L.leak, 0.5));
  lk.addColorStop(0.5, hex(L.leak, 0.12));
  lk.addColorStop(1, "#0000");
  g.fillStyle = lk;
  g.fillRect(0, 0, W, H);
  g.restore();
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.78);
  v.addColorStop(0, "#0000");
  v.addColorStop(1, "#05031466");
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  g.save();
  g.globalCompositeOperation = "overlay";
  g.globalAlpha = 0.2;
  const z = W / 700;
  g.scale(z, z);
  g.fillStyle = g.createPattern(noise(), "repeat")!;
  g.fillRect(0, 0, W / z, H / z);
  g.restore();
  const [Y, M, D] = s.date.split("-");
  stamp(g, `'${Y!.slice(2)} ${+M!} ${+D!}`, W - 5 * u, H - 5 * u, 5 * u);
}
/** The gel pen on top. `progress` runs 0 to 1 as the constellation gets drawn. */
export function pen(canvas: HTMLCanvasElement, s: Snap, color: string, progress = 1) {
  const W = canvas.width,
    H = canvas.height,
    g = canvas.getContext("2d")!,
    u = W / 100,
    r = rng(s.scene * 53 + 11);
  const { o, fig, at } = view(s, W, H);
  const parts: ((p: number) => void)[] = [];
  const seen: [number, number][] = [];
  const star = (x: number, y: number) => {
    if (seen.some(([a, b]) => Math.hypot(x - a, y - b) < 2.7 * u)) return;
    seen.push([x, y]);
    const q = 1.45 * u,
      a0 = r(),
      jag = Array.from({ length: 10 }, (_, i) => (i % 2 ? q * 0.46 : q * (0.95 + r() * 0.15)));
    parts.push((p) => {
      g.lineWidth = u * 0.4;
      g.beginPath();
      jag.forEach((z, i) => {
        const a = a0 + (i * Math.PI) / 5;
        g.lineTo(x + Math.sin(a) * z * p, y - Math.cos(a) * z * p);
      });
      g.closePath();
      g.fill();
      g.stroke();
    });
  };
  for (const line of fig.lines)
    line.forEach((point, i) => {
      const [x2, y2] = at(o.horizontal(point));
      if (i) {
        const [x1, y1] = at(o.horizontal(line[i - 1]!)),
          d = Math.hypot(x2 - x1, y2 - y1),
          n = Math.min(0.3, (2.3 * u) / d),
          w = u * (0.5 + r() * 0.14);
        const j = () => (r() - 0.5) * Math.min(d * 0.09, 2 * u);
        const ax = x1 + (x2 - x1) * n,
          ay = y1 + (y2 - y1) * n,
          bx = x2 - (x2 - x1) * n,
          by = y2 - (y2 - y1) * n,
          mx = (x1 + x2) / 2 + j(),
          my = (y1 + y2) / 2 + j();
        // The first p of the curve is itself a curve, so the line grows instead of appearing.
        parts.push((p) => {
          const kx = ax + (mx - ax) * p,
            ky = ay + (my - ay) * p,
            lx = mx + (bx - mx) * p,
            ly = my + (by - my) * p;
          g.lineWidth = w;
          g.beginPath();
          g.moveTo(ax, ay);
          g.quadraticCurveTo(kx, ky, kx + (lx - kx) * p, ky + (ly - ky) * p);
          g.stroke();
        });
      }
      star(x2, y2);
    });
  g.save();
  g.strokeStyle = g.fillStyle = color;
  g.lineCap = g.lineJoin = "round";
  g.shadowColor = "#0005";
  g.shadowBlur = u * 0.8;
  g.shadowOffsetY = u * 0.25;
  const done = progress * parts.length;
  parts.forEach((part, i) => {
    if (done > i) part(Math.min(1, done - i));
  });
  g.restore();
}
