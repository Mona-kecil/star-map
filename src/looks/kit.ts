// What both versions of the trial page share: the example nights, the photos, the strips and the video.
import { type CityName, type MomentId, MOMENTS, type TemplateId } from "../lib/video";
import { timeline } from "../sky/timeline";
import { film, pen, type Snap } from "./film";

export type Night = { moment: MomentId; date: string; city: CityName; example: boolean };
export type Shot = { snap: Snap; caption: string };

export const YELLOW = "#ffe14d";
export const WIDTH = 960;
export const HEIGHT = 720;
const EXAMPLES: Record<MomentId, [date: string, city: CityName]> = {
  lahir_kamu: ["2003-05-12", "Surabaya"],
  lahir_aku: ["2002-09-30", "Medan"],
  ketemu: ["2024-08-17", "Yogyakarta"],
  rasa: ["2024-11-02", "Yogyakarta"],
  jadian: ["2025-02-14", "Yogyakarta"],
  nikah: ["2026-06-20", "Bandung"],
  favorit: ["2024-07-06", "Yogyakarta"],
  lahir_ibu: ["1974-04-21", "Solo"],
  jadi_ibu: ["2002-09-30", "Semarang"],
  ketemu_lagi: ["2027-02-14", "Yogyakarta"],
};
export const example = (moment: MomentId): Night => {
  const [date, city] = EXAMPLES[moment];
  return { moment, date, city, example: true };
};
export const WORDS: Record<TemplateId, { names: string; message: string }> = {
  pasangan: { names: "rani & dimas", message: "jauh dikit gak papa, langitnya masih sama" },
  ibu: { names: "ibu & rani", message: "makasih udah jadi Ibuku" },
};
/** The strips and the video in the chat always show our example, whatever the visitor is making. */
export const SAMPLES: Record<TemplateId, Night[]> = {
  pasangan: [example("lahir_aku"), example("lahir_kamu"), example("jadian")],
  ibu: [example("lahir_ibu"), example("jadi_ibu"), example("favorit")],
};
export const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`missing ${selector}`);
  return found;
};
export const all = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => [
  ...root.querySelectorAll<T>(selector),
];
export const make = (tag: string, className = "", text = "") => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};
export const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
export const still = matchMedia("(prefers-reduced-motion: reduce)");

/** Every night gets its own made-up scenery, and keeps it when the others change. */
const SCENES: Partial<Record<MomentId, number>> = {
  lahir_aku: 1,
  lahir_kamu: 0,
  lahir_ibu: 1,
  jadi_ibu: 0,
  ketemu: 0,
  rasa: 1,
  nikah: 1,
};
export function shots(who: TemplateId, nights: Night[]): Shot[] {
  const video = {
    template: who,
    frame: "putih" as const,
    names: "",
    message: "",
    nights: nights.map(({ moment, date, city }) => ({ moment, date, city, time: "20:00", glow: "auto" as const })),
  };
  return (timeline(video)?.stops ?? []).map(({ moment, night, pick }) => {
    if (!pick) throw new Error(`nothing named is up on ${night.date}`);
    return {
      snap: { ...night, pick, scene: moment ? (SCENES[moment] ?? 2) : 3 },
      caption: moment ? MOMENTS[moment] : "malam ini",
    };
  });
}

// A photo takes a phone a moment to draw, so each one is drawn once.
const prints = new Map<string, HTMLCanvasElement>();
export function show(canvas: HTMLCanvasElement, { snap }: Shot, color: string | null) {
  const key = JSON.stringify(snap);
  let print = prints.get(key);
  if (!print) {
    print = document.createElement("canvas");
    print.width = WIDTH;
    print.height = HEIGHT;
    film(print, snap);
    if (prints.size > 40) prints.clear();
    prints.set(key, print);
  }
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.getContext("2d")!.drawImage(print, 0, 0);
  if (color) pen(canvas, snap, color);
}
export function strip(list: Shot[], className: string, color: string, names: string) {
  const paper = make("div", `strip ${className}`);
  for (const shot of list) {
    const canvas = document.createElement("canvas");
    show(canvas, shot, color);
    paper.append(canvas);
  }
  paper.append(make("p", "names", names));
  return paper;
}

export const settle = (p: number) => 1 - (1 - p) ** 3;
const glide = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);
const mix = (from: number, to: number, p: number) => from + (to - from) * p;
class Stopped extends Error {}

/** The video, played with page elements. Every shot lives in its slot on the strip and starts blown up in the middle. */
export function createPlayer(stage: HTMLElement) {
  let turn = 0;
  async function tween(run: number, ms: number, step: (p: number) => void = () => {}) {
    if (run !== turn) throw new Stopped();
    if (still.matches) return step(1);
    const start = performance.now();
    for (let p = 0; p < 1;) {
      await frame();
      if (run !== turn) throw new Stopped();
      p = Math.min(1, Math.max(0, (performance.now() - start) / ms));
      step(p);
    }
  }
  async function run(mine: number, list: Shot[], { names, message }: { names: string; message: string }) {
    await document.fonts.ready;
    if (mine !== turn) throw new Stopped();
    const layout = make("div", "layout");
    stage.style.setProperty("--n", String(list.length));
    // Fewer photos make a shorter strip, so it can be shown bigger at the end.
    const size = list.length > 3 ? 0.86 : 1.02;
    stage.style.setProperty("--size", String(size));
    const figures = list.map((shot, i) => {
      const figure = make("figure", "shot");
      figure.style.setProperty("--i", String(i));
      const photo = document.createElement("canvas");
      show(photo, shot, null);
      const ink = document.createElement("canvas");
      ink.className = "ink";
      ink.width = WIDTH;
      ink.height = HEIGHT;
      figure.append(photo, ink);
      figure.style.opacity = "0";
      return { figure, ink, shot };
    });
    layout.append(
      ...list.map((_, i) => {
        const slot = make("i", "slot");
        slot.style.setProperty("--i", String(i));
        return slot;
      }),
      ...figures.map(({ figure }) => figure),
      make("p", "foot", names),
    );
    const caption = make("p", "caption");
    const words = make("p", "message", message);
    words.style.opacity = "0";
    const flash = make("div", "flash");
    stage.replaceChildren(layout, caption, words, flash);

    const { offsetWidth: width, offsetHeight: height } = stage;
    for (const { figure, ink, shot } of figures) {
      const scale = (width * 0.88) / figure.offsetWidth;
      const dx = width / 2 - layout.offsetLeft - figure.offsetLeft - figure.offsetWidth / 2;
      const dy = height * 0.42 - layout.offsetTop - figure.offsetTop - figure.offsetHeight / 2;
      const put = (p: number) => {
        figure.style.translate = `${mix(dx, 0, p)}px ${mix(dy, 0, p)}px`;
        figure.style.scale = String(mix(scale, 1, p));
      };
      figure.style.zIndex = "5";
      put(0);
      caption.textContent = shot.caption;
      figure.style.opacity = "1";
      await tween(mine, 420, (p) => (flash.style.opacity = String(0.95 * (1 - settle(p)))));
      await tween(mine, 1150, (p) => {
        ink.getContext("2d")!.clearRect(0, 0, WIDTH, HEIGHT);
        pen(ink, shot.snap, "#fff", p);
      });
      await tween(mine, 750);
      caption.textContent = "";
      await tween(mine, 520, (p) => put(glide(p)));
      figure.style.zIndex = "";
    }
    const second = strip(list, "w", YELLOW, names);
    stage.insertBefore(second, layout);
    await tween(mine, 800, (p) => {
      const q = glide(p);
      layout.style.rotate = `${-5 * q}deg`;
      layout.style.scale = String(mix(1, size, q));
      layout.style.translate = `${-20 * q}cqw ${-9 * q}cqw`;
      second.style.translate = `0 ${-125 * (1 - settle(p))}%`;
    });
    await tween(mine, 400, (p) => (words.style.opacity = String(p)));
  }
  return {
    /** True once it has played to the end, false when something stopped it. */
    async play(list: Shot[], words: { names: string; message: string }) {
      const mine = ++turn;
      try {
        await run(mine, list, words);
        return true;
      } catch (error) {
        if (error instanceof Stopped) return false;
        throw error;
      }
    },
    wait: (ms: number) =>
      tween(turn, ms).then(
        () => true,
        () => false,
      ),
    stop: () => void turn++,
  };
}
