// A throwaway landing page in the Photobox look, to agree on before the real one is rebuilt.
// Delete src/looks/looks.* and src/pages/looks.astro after that. film.ts, the photos, moves on to the real page.
import {
  type CityName,
  CONSTELLATIONS,
  LIMITS,
  type MomentId,
  MOMENTS,
  type TemplateId,
  TEMPLATES,
} from "../lib/video";
import { timeline } from "../sky/timeline";
import { film, pen, type Snap } from "./film";

type Night = { moment: MomentId; date: string; city: CityName; example: boolean };
type Shot = { snap: Snap; caption: string };

const YELLOW = "#ffe14d";
const WIDTH = 960;
const HEIGHT = 720;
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
const example = (moment: MomentId): Night => {
  const [date, city] = EXAMPLES[moment];
  return { moment, date, city, example: true };
};
const WORDS: Record<TemplateId, { names: string; message: string }> = {
  pasangan: { names: "rani & dimas", message: "jauh dikit gak papa, langitnya masih sama" },
  ibu: { names: "ibu & rani", message: "makasih udah jadi Ibuku" },
};
/** The strips and the video in the chat always show our example, whatever the visitor is making. */
const SAMPLES: Record<TemplateId, Night[]> = {
  pasangan: [example("lahir_aku"), example("lahir_kamu"), example("jadian")],
  ibu: [example("lahir_ibu"), example("jadi_ibu"), example("favorit")],
};
/** The visitor starts with one night, so there is one thing to change. */
const drafts: Record<TemplateId, Night[]> = { pasangan: [example("jadian")], ibu: [example("lahir_ibu")] };
const NEXT: Record<TemplateId, MomentId[]> = {
  pasangan: ["jadian", "lahir_kamu", "lahir_aku", "ketemu", "favorit"],
  ibu: ["lahir_ibu", "jadi_ibu", "favorit"],
};

const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`missing ${selector}`);
  return found;
};
const all = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => [
  ...root.querySelectorAll<T>(selector),
];
const make = (tag: string, className = "", text = "") => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const still = matchMedia("(prefers-reduced-motion: reduce)");

let who: TemplateId = "pasangan";
let current = 0;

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
function shots(nights: Night[]): Shot[] {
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
function show(canvas: HTMLCanvasElement, { snap }: Shot, color: string | null) {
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
function strip(list: Shot[], className: string, color: string, names: string) {
  const paper = make("div", `strip ${className}`);
  for (const shot of list) {
    const canvas = document.createElement("canvas");
    show(canvas, shot, color);
    paper.append(canvas);
  }
  paper.append(make("p", "names", names));
  return paper;
}

const settle = (p: number) => 1 - (1 - p) ** 3;
const glide = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);
const mix = (from: number, to: number, p: number) => from + (to - from) * p;
class Stopped extends Error {}

/** The video, played with page elements. Every shot lives in its slot on the strip and starts blown up in the middle. */
function createPlayer(stage: HTMLElement) {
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

// The top of the page and the chat
let painting = 0;
async function paintHero() {
  const mine = ++painting;
  const list = shots(SAMPLES[who]);
  for (const name of all(".hero .names")) name.textContent = WORDS[who].names;
  for (const canvas of all<HTMLCanvasElement>(".hero canvas")) {
    show(canvas, list[+canvas.dataset["n"]!]!, "yellow" in canvas.dataset ? YELLOW : "#fff");
    // One photo per frame keeps the page responsive while they develop.
    await frame();
    if (mine !== painting) return;
  }
}
const sampler = createPlayer($("#sample"));
let sampleSeen = false;
async function loopSample() {
  while (sampleSeen && (await sampler.play(shots(SAMPLES[who]), WORDS[who]))) {
    if (still.matches || !(await sampler.wait(3500))) return;
  }
}
new IntersectionObserver(
  ([entry]) => {
    sampleSeen = entry!.isIntersecting;
    if (sampleSeen) void loopSample();
    else sampler.stop();
  },
  { threshold: 0.25 },
).observe($("#sample"));

// Trying it out: one photo at a time
const moment = $<HTMLSelectElement>("#moment");
const date = $<HTMLInputElement>("#date");
const city = $<HTMLSelectElement>("#city");
const names = $<HTMLInputElement>("#names");
const message = $<HTMLInputElement>("#message");
const words = () => ({
  names: names.value.trim() || WORDS[who].names,
  message: message.value.trim() || WORDS[who].message,
});
date.max = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

function paintTry(flash = false) {
  const nights = drafts[who];
  const night = nights[current]!;
  const list = shots(nights);
  const shotOf = (one: Night) => list.find(({ caption }) => caption === MOMENTS[one.moment])!;
  const shot = shotOf(night);
  show($<HTMLCanvasElement>("#big"), shot, "#fff");
  $("#big-caption").textContent = shot.caption;
  $("#big-place").textContent = night.example
    ? "Masih contoh, ganti tanggalnya"
    : `${CONSTELLATIONS[shot.snap.pick]} di atas ${night.city}, jam 8 malem`;
  if (flash && !still.matches) $(".big .flash").animate({ opacity: [0.95, 0] }, { duration: 500, easing: "ease-out" });

  const taken = nights.map((one) => one.moment);
  const offered = TEMPLATES[who].moments.filter((id) => id !== "ketemu_lagi");
  moment.replaceChildren(
    ...offered
      .filter((id) => id === night.moment || !taken.includes(id))
      .map((id) => new Option(MOMENTS[id], id, false, id === night.moment)),
  );
  date.value = night.date;
  city.value = night.city;
  $("#remove").hidden = nights.length === 1;

  const next = NEXT[who].filter((id) => !taken.includes(id));
  $("#frames").replaceChildren(
    ...Array.from({ length: LIMITS.nights }, (_, i) => {
      const button = make("button") as HTMLButtonElement;
      button.type = "button";
      const own = nights[i];
      if (own) {
        const canvas = document.createElement("canvas");
        show(canvas, shotOf(own), "#fff");
        button.append(canvas);
        button.setAttribute("aria-label", MOMENTS[own.moment]);
        button.setAttribute("aria-pressed", String(i === current));
        button.onclick = () => {
          current = i;
          paintTry();
        };
      } else {
        const id = next[i - nights.length]!;
        button.className = "empty";
        button.textContent = `+ ${MOMENTS[id]}`;
        button.onclick = () => {
          current = nights.push(example(id)) - 1;
          paintTry(true);
          paintProof();
        };
      }
      return button;
    }),
  );
}
function paintProof() {
  $("#proof").replaceChildren(strip(shots(drafts[who]), "w", YELLOW, words().names));
}
moment.onchange = () => {
  const night = drafts[who][current]!;
  night.moment = moment.value as MomentId;
  if (night.example) Object.assign(night, example(night.moment));
  paintTry(true);
  paintProof();
};
const retake = () => {
  if (!date.value || !date.validity.valid) return;
  const night = drafts[who][current]!;
  if (night.date !== date.value) night.example = false;
  night.date = date.value;
  night.city = city.value as CityName;
  paintTry(true);
  paintProof();
};
date.onchange = retake;
city.onchange = retake;
$("#remove").onclick = () => {
  drafts[who].splice(current, 1);
  current = 0;
  paintTry();
  paintProof();
};

// Watching it
const player = $("#player");
const viewer = createPlayer($("#stage"));
async function watch() {
  $("#after").classList.remove("ready");
  player.hidden = false;
  document.documentElement.classList.add("playing");
  sampler.stop();
  $("#close").focus({ preventScroll: true });
  if (await viewer.play(shots(drafts[who]), words())) $("#after").classList.add("ready");
}
function close() {
  viewer.stop();
  player.hidden = true;
  document.documentElement.classList.remove("playing");
}
$("#maker").onsubmit = (event) => {
  event.preventDefault();
  void watch();
};
$("#again").onclick = () => void watch();
$("#close").onclick = () => {
  close();
  $("#play").focus({ preventScroll: true });
};
$("#want").onclick = () => {
  close();
  $("#pesen").scrollIntoView();
  names.focus({ preventScroll: true });
};
addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !player.hidden) $("#close").click();
});

names.oninput = () => {
  for (const name of all("#proof .names")) name.textContent = words().names;
};
$("#buy").onsubmit = (event) => {
  event.preventDefault();
  $("#said").textContent = "Halaman ini masih contoh, jadi belum bisa bayar.";
};
for (const one of all(".hero .strip"))
  one.onclick = () => {
    for (const other of all(".hero .strip")) other.classList.toggle("front", other === one);
  };

function giveTo(next: TemplateId) {
  who = next;
  current = 0;
  document.documentElement.dataset["who"] = who;
  for (const button of all(".pick button")) button.setAttribute("aria-pressed", String(button.dataset["who"] === who));
  names.placeholder = WORDS[who].names;
  message.placeholder = WORDS[who].message;
  void paintHero();
  paintTry();
  paintProof();
  if (sampleSeen) void loopSample();
}
for (const button of all(".pick button")) button.onclick = () => giveTo(button.dataset["who"] as TemplateId);
giveTo("pasangan");
