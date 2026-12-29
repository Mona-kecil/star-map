import afterglowUrl from "../assets/place/afterglow.webp?url";
import deckUrl from "../assets/place/deck.webp?url";
import marshUrl from "../assets/place/marsh.webp?url";
import valleyUrl from "../assets/place/valley.webp?url";
import { solo } from "./figure";
import { type createStage, type Picture, put } from "./stage";

const URLS = [afterglowUrl, valleyUrl, deckUrl, marshUrl] as const;
const pics = URLS.map(() => new Image());
export const sky = pics[0]!;

let ready: Promise<void> | null = null;
export function shoreReady() {
  ready ??= Promise.all(
    URLS.map(async (src, i) => {
      pics[i]!.src = src;
      await pics[i]!.decode();
    }),
  )
    .then(() => undefined)
    .catch((error: unknown) => {
      ready = null;
      throw error;
    });
  return ready;
}

type Stage = ReturnType<typeof createStage>;

export function shore(stage: Stage, skyPic?: Picture, person = solo()) {
  const [valley, deck, marsh] = pics.slice(1).map((img) => stage.picture(img));
  const actor = stage.picture(person);
  const flies = Array.from({ length: 45 }, (_, i) => {
    const r = (k: number) => Math.abs(Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1;
    return {
      x: r(1) * 1080,
      y: 1457 + r(2) ** 0.88 * 451,
      r: i < 8 ? 8 + r(3) * 14 : 1.2 + r(3) * 1.8,
      a: r(4) * 6.28,
      b: 1 + Math.floor(r(5) * 2),
    };
  });
  return (seconds: number, mx = 0, power = 0) => {
    const t = ((((seconds % 10) + 10) % 10) * Math.PI) / 5;
    if (skyPic) {
      const far = put(540, 710, 6400);
      stage.show(skyPic, { at: far.at, size: [860 * far.k, 910 * far.k] });
    } else {
      stage.clear();
    }
    const saved = { ...stage.cam };
    Object.assign(stage.cam, { x: 0, y: 0, z: 0, lookX: 0, lookY: 0 });
    const x = Math.sin(t);
    const y = Math.cos(t);
    const dx = 3 * x;
    stage.water(valley!, { at: [540 + dx, 960, 0], size: [544, 960] }, t, mx, power);
    stage.glow([1, 0.494, 0.18, 0.28], { at: [523 + dx, 1569, 0], size: [323, 114], add: true });
    for (const [px, py] of [
      [273, 1601],
      [316, 1594],
      [492, 1600],
      [707, 1598],
      [794, 1600],
      [893, 1603],
    ] as const) {
      stage.glow([1, 0.62, 0.31, 0.235], { at: [px + dx, py, 0], size: [89, 43], add: true });
    }
    const tx = 9 * x;
    const ty = 3 * y;
    stage.show(deck!, { at: [540 + tx, 960 + ty, 0], size: [540, 967], light: [0.63, 0.75, 0.99] });
    const X = 451 + tx;
    const Y = 1747 + ty;
    stage.glow([0.005, 0.008, 0.028, 0.94], { at: [X - 14, Y, 0], size: [190, 30] });
    stage.show(actor, { at: [X, Y - 75, 0], size: [117, 90] });
    stage.show(marsh!, {
      at: [540 + 17 * x + 3 * Math.sin(3 * t), 960 + 6 * y, 0],
      size: [568, 976],
      turn: [0, 0, 0.0045 * Math.sin(2 * t)],
    });
    for (const [i, f] of flies.entries()) {
      const { r, a, b } = f;
      const fx = f.x + 28 * Math.sin(t * b + a);
      const fy = f.y + 21 * Math.sin(t * b + a * 2);
      const blink = 0.26 + 0.74 * Math.max(0, Math.sin(t * (b + 1) + a * 3)) ** 1.5;
      if (i >= 8) stage.glow([1, 0.62, 0.18, 0.63 * blink], { at: [fx, fy, 0], size: [r * 10, r * 10], add: true });
      stage.bokeh(
        [1, 0.82, 0.47, (i < 8 ? 0.18 : 1.45) * blink],
        { at: [fx, fy, 0], size: [r, r], add: true },
        i < 8 ? 0.22 : 0.9,
      );
    }
    Object.assign(stage.cam, saved);
  };
}
