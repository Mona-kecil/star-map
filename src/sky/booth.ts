// The photobox around the sky: curtain, stickers, and the strips with their frames. Everything is drawn here, no image files.
import type { FrameId } from "../lib/video";
import { placePhoto } from "./photo";

export const BUBBLE = '"Bagel Fat One",system-ui,sans-serif';
export const PLAIN = "Figtree,system-ui,sans-serif";
export const CHERRY = "#c3163a";
export const BUTTER = "#ffe04d";
export const WINE = "#7d0721";

type Context = CanvasRenderingContext2D;
export const context = (canvas: HTMLCanvasElement) => canvas.getContext("2d") as Context;
export function sheet(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  return canvas;
}

/** The booth's curtain with its rail. */
export function paintCurtain(width: number, height: number) {
  const canvas = sheet(width, height);
  const g = context(canvas);
  const fold = width / 9;
  for (let x = 0; x < width; x += fold) {
    const pleat = g.createLinearGradient(x, 0, x + fold, 0);
    for (const [stop, color] of [
      [0, "#8d0a26"],
      [0.26, "#c3163a"],
      [0.48, "#e2325a"],
      [0.72, "#c8183f"],
      [1, "#7d0721"],
    ] as const)
      pleat.addColorStop(stop, color);
    g.fillStyle = pleat;
    g.fillRect(x, 0, fold + 1, height);
  }
  const light = g.createRadialGradient(width / 2, height * 0.34, 0, width / 2, height * 0.34, height * 0.55);
  light.addColorStop(0, "rgba(255,217,230,.5)");
  light.addColorStop(1, "rgba(255,217,230,0)");
  g.fillStyle = light;
  g.fillRect(0, 0, width, height);
  const floor = g.createLinearGradient(0, height * 0.7, 0, height);
  floor.addColorStop(0, "rgba(75,4,22,0)");
  floor.addColorStop(1, "rgba(75,4,22,.7)");
  g.fillStyle = floor;
  g.fillRect(0, 0, width, height);
  const rail = g.createLinearGradient(0, 0, 0, 34);
  for (const [stop, color] of [
    [0, "#fdfdff"],
    [0.45, "#8f98ad"],
    [0.6, "#e9edf5"],
    [1, "#6d7588"],
  ] as const)
    rail.addColorStop(stop, color);
  g.fillStyle = rail;
  g.fillRect(0, 0, width, 34);
  return canvas;
}

// Each about 40 units wide, around its own middle.
const HEART = "M0 17C-26 0-15-18 0-7 15-18 26 0 0 17Z";
const STAR = "M0-19 5.6-7 18-5.4 9 3.6 11.4 17 0 10.6-11.4 17-9 3.6-18-5.4-5.6-7Z";
const SPARK = "M0-20C2-5 5-2 20 0 5 2 2 5 0 20-2 5-5 2-20 0-5-2-2-5 0-20Z";
const PETAL = "M0-3C-9-10-7-20 0-20S9-10 0-3Z";

/** Canvas paths cannot be made before there is a page, so each is made when first used. */
const paths = new Map<string, Path2D>();
function path(shape: string) {
  let found = paths.get(shape);
  if (!found) paths.set(shape, (found = new Path2D(shape)));
  return found;
}

export type StickerId = "heart" | "star" | "flower" | "smile" | "spark";
/** `size` is the sticker's width. */
export function sticker(g: Context, id: StickerId, x: number, y: number, size: number, turn = 0) {
  if (size <= 0) return;
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(size / 40, size / 40);
  g.lineJoin = g.lineCap = "round";
  const cut = (outline: () => void) => {
    g.save();
    g.shadowColor = "rgba(60,0,20,.45)";
    g.shadowBlur = size / 12;
    g.shadowOffsetY = size / 20;
    g.strokeStyle = g.fillStyle = "#fff";
    g.lineWidth = 6;
    outline();
    g.restore();
  };
  if (id === "smile") {
    cut(() => {
      g.beginPath();
      g.arc(0, 0, 17, 0, 7);
      g.stroke();
      g.fill();
    });
    g.fillStyle = BUTTER;
    g.beginPath();
    g.arc(0, 0, 17, 0, 7);
    g.fill();
    g.fillStyle = "#2b0a14";
    for (const eye of [-5.5, 5.5]) {
      g.beginPath();
      g.ellipse(eye, -4.5, 2, 4, 0, 0, 7);
      g.fill();
    }
    g.strokeStyle = "#2b0a14";
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(0, 0, 10.5, 0.35, Math.PI - 0.35);
    g.stroke();
  } else if (id === "flower") {
    const petals = (draw: (petal: Path2D) => void) => {
      for (let i = 0; i < 5; i++) {
        g.save();
        g.rotate((i * 2 * Math.PI) / 5);
        draw(path(PETAL));
        g.restore();
      }
    };
    cut(() => petals((petal) => g.stroke(petal)));
    g.fillStyle = "#ff8fb4";
    petals((petal) => g.fill(petal));
    g.fillStyle = BUTTER;
    g.beginPath();
    g.arc(0, 0, 5.4, 0, 7);
    g.fill();
  } else {
    const shape = path(id === "heart" ? HEART : id === "star" ? STAR : SPARK);
    cut(() => g.stroke(shape));
    g.fillStyle = id === "heart" ? "#ff4f7e" : id === "star" ? BUTTER : "#8fd0ff";
    g.fill(shape);
    if (id === "heart") {
      g.strokeStyle = "#fff";
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(-7, -4, 4.5, Math.PI, Math.PI * 1.5);
      g.stroke();
    }
  }
  g.restore();
}

/** The same scatter every time, so a strip looks the same in the preview, the video and the picture. */
function scatter(width: number, height: number, gap: number, draw: (x: number, y: number, chance: number) => void) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let odd = 0;
  for (let y = gap / 3; y < height + gap; y += gap * 0.86) {
    odd = odd ? 0 : gap / 2;
    for (let x = odd; x < width + gap; x += gap)
      draw(x + (random() - 0.5) * gap * 0.3, y + (random() - 0.5) * gap * 0.3, random());
  }
}
function stamps(g: Context, shape: string, color: string, width: number, height: number, gap: number) {
  g.fillStyle = color;
  scatter(width, height, gap, (x, y, chance) => {
    g.save();
    g.translate(x, y);
    g.rotate((chance - 0.5) * 0.9);
    g.scale(0.55 + chance * 0.25, 0.55 + chance * 0.25);
    g.fill(path(shape));
    g.restore();
  });
}

type Frame = { ink: string; paint: (g: Context, width: number, height: number) => void };
const fill = (g: Context, color: string, width: number, height: number) => {
  g.fillStyle = color;
  g.fillRect(0, 0, width, height);
};
const STRIPS: Record<FrameId, Frame> = {
  putih: { ink: CHERRY, paint: (g, w, h) => fill(g, "#fffdfb", w, h) },
  pink: {
    ink: CHERRY,
    paint: (g, w, h) => {
      fill(g, "#ffb7cf", w, h);
      stamps(g, HEART, "#ff94b8", w, h, 62);
    },
  },
  macan: {
    ink: "#5a0f2c",
    paint: (g, w, h) => {
      fill(g, "#ffa3c4", w, h);
      g.lineCap = "round";
      scatter(w, h, 50, (x, y, chance) => {
        const r = 9 + chance * 7;
        const turn = chance * 6.3;
        g.fillStyle = "#f06a9a";
        g.beginPath();
        g.ellipse(x, y, r, r * 0.75, turn, 0, 7);
        g.fill();
        g.strokeStyle = "#5a0f2c";
        g.lineWidth = 6.5;
        for (const from of [0.2, 2.4, 4.4]) {
          g.beginPath();
          g.ellipse(x, y, r + 3, r * 0.75 + 3, turn, from, from + 1 + chance * 0.5);
          g.stroke();
        }
      });
    },
  },
  biru: {
    ink: "#1f3fae",
    paint: (g, w, h) => {
      fill(g, "#b9d9ff", w, h);
      stamps(g, STAR, "#fff", w, h, 66);
    },
  },
  hitam: {
    ink: "#fff",
    paint: (g, w, h) => {
      fill(g, "#17131f", w, h);
      stamps(g, SPARK, "#8d93ad", w, h, 64);
    },
  },
};

export type StripPhoto = { photo: HTMLCanvasElement; stamp: string };

const EDGE = 30;
const GAP = 20;
const FOOT = 176;
/** How wide each photo is on a strip of two, three or four, so every strip is about as tall as the others. */
const PHOTO_WIDTH: Record<number, number> = { 2: 640, 3: 500, 4: 396 };

/** A printed strip, oldest night on top. */
export function printStrip(photos: StripPhoto[], names: string, small: string, frame: FrameId) {
  const width = PHOTO_WIDTH[photos.length] ?? 396;
  const height = Math.round(width * 0.75);
  const canvas = sheet(width + 2 * EDGE, EDGE + photos.length * (height + GAP) + FOOT);
  const g = context(canvas);
  const { ink, paint } = STRIPS[frame];
  paint(g, canvas.width, canvas.height);
  photos.forEach(({ photo, stamp }, i) => {
    placePhoto(g, photo, stamp, [EDGE, EDGE + i * (height + GAP), width, height]);
  });

  const middle = canvas.width / 2;
  const top = canvas.height - FOOT;
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.lineJoin = "round";
  let size = 84;
  do g.font = `${size}px ${BUBBLE}`;
  while (g.measureText(names).width > width - 10 && (size -= 2) > 18);
  // The pattern stays clear of the letters.
  g.strokeStyle = ink === "#fff" ? "#17131f" : "#fff";
  g.lineWidth = frame === "putih" ? 0.01 : size * 0.3;
  g.strokeText(names, middle, top + 58 + size * 0.34);
  g.fillStyle = ink;
  g.fillText(names, middle, top + 58 + size * 0.34);
  g.font = `600 25px ${PLAIN}`;
  g.lineWidth = frame === "putih" ? 0.01 : 9;
  g.strokeText(small, middle, top + 136);
  g.fillText(small, middle, top + 136);
  return canvas;
}

/** A small tile of a frame's pattern, for the menu. */
export function paintSwatch(canvas: HTMLCanvasElement, frame: FrameId) {
  STRIPS[frame].paint(context(canvas), canvas.width, canvas.height);
}
