// A throwaway page to compare three looks for Sky Rewind. Delete src/looks and src/pages/looks.astro after the pick.
import { MOMENTS, type CityName, type MomentId, type TemplateId } from "../lib/video";
import { timeline } from "../sky/timeline";
import { film, pen, type Snap } from "./film";

type Look = "diary" | "digicam" | "booth";
type Shot = { snap: Snap; caption: string };

const LOOKS: Look[] = ["diary", "digicam", "booth"];
const SIZES: Record<Look, [number, number]> = { diary: [840, 700], digicam: [960, 720], booth: [960, 720] };
const PENS: Record<Look, string[]> = {
  diary: ["#fff", "#ffe98a", "#ffb3d6", "#fff"],
  digicam: ["#fff", "#fff", "#fff", "#fff"],
  booth: ["#fff", "#fff", "#fff", "#fff"],
};
const YELLOW = "#ffe14d";
const SCENES = [1, 0, 2, 3];

type Draft = { names: string; nights: { moment: MomentId; date: string; city: CityName }[] };
const drafts: Record<TemplateId, Draft> = {
  pasangan: {
    names: "rani & dimas",
    nights: [
      { moment: "lahir_aku", date: "2002-09-30", city: "Medan" },
      { moment: "lahir_kamu", date: "2003-05-12", city: "Surabaya" },
      { moment: "jadian", date: "2025-02-14", city: "Yogyakarta" },
    ],
  },
  ibu: {
    names: "buat Ibu",
    nights: [
      { moment: "lahir_ibu", date: "1974-04-21", city: "Solo" },
      { moment: "jadi_ibu", date: "2002-09-30", city: "Semarang" },
      { moment: "favorit", date: "2024-07-06", city: "Yogyakarta" },
    ],
  },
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

let look: Look = "diary";
let who: TemplateId = "pasangan";
let onScreen = 2;

function shots(): Shot[] {
  const { names, nights } = drafts[who];
  const video = {
    template: who,
    frame: "putih" as const,
    names,
    message: "",
    nights: nights.map((night) => ({ ...night, time: "20:00", glow: "auto" as const })),
  };
  return (timeline(video)?.stops ?? []).map(({ moment, night, pick }, i) => {
    if (!pick) throw new Error(`nothing named is up on ${night.date}`);
    return {
      snap: { ...night, pick, scene: SCENES[i]! },
      caption: moment ? MOMENTS[moment] : "malam ini",
    };
  });
}

// A photo takes a phone a moment to draw, so each one is drawn once per size.
const prints = new Map<string, HTMLCanvasElement>();
function print({ snap }: Shot, [width, height]: [number, number]) {
  const key = JSON.stringify([snap, width, height]);
  let done = prints.get(key);
  if (!done) {
    done = document.createElement("canvas");
    done.width = width;
    done.height = height;
    film(done, snap);
    if (prints.size > 40) prints.clear();
    prints.set(key, done);
  }
  return done;
}
function show(canvas: HTMLCanvasElement, shot: Shot, color: string | null) {
  const source = print(shot, SIZES[look]);
  canvas.width = source.width;
  canvas.height = source.height;
  canvas.getContext("2d")!.drawImage(source, 0, 0);
  if (color) pen(canvas, shot.snap, color);
}

let painting = 0;
async function paint() {
  const mine = ++painting;
  const list = shots();
  const hero = $(`.hero.${look}`);
  for (const name of all(".names", hero)) name.textContent = drafts[who].names;
  for (const caption of all("[data-caption]", hero)) caption.textContent = list[+caption.dataset["caption"]!]!.caption;
  if (look === "digicam") {
    $(".hud span", hero).textContent = list[onScreen]!.caption;
    all(".roll button", hero).forEach((button, i) => button.setAttribute("aria-pressed", String(i === onScreen)));
  }
  for (const canvas of all<HTMLCanvasElement>("canvas", hero)) {
    const slot = canvas.dataset["n"]!;
    const i = slot === "screen" ? onScreen : +slot;
    show(canvas, list[i]!, "yellow" in canvas.dataset ? YELLOW : PENS[look][i]!);
    // One photo per frame keeps the page responsive while they develop.
    await frame();
    if (mine !== painting) return;
  }
}

// The video, played with page elements. Every shot lives in its final slot and starts blown up in the middle.
const player = $("#player");
const stage = $("#stage");
const again = $("#again");
const still = matchMedia("(prefers-reduced-motion: reduce)");
let turn = 0;
class Stopped extends Error {}

const settle = (p: number) => 1 - (1 - p) ** 3;
const glide = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);
const mix = (from: number, to: number, p: number) => from + (to - from) * p;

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

function strip(list: Shot[], className: string, color: string) {
  const strip = make("div", `strip ${className}`);
  for (const shot of list) {
    const canvas = document.createElement("canvas");
    show(canvas, shot, color);
    strip.append(canvas);
  }
  strip.append(make("p", "", drafts[who].names));
  return strip;
}

function buildStage(list: Shot[]) {
  const layout = make("div", "layout");
  const figures = list.map((shot, i) => {
    const figure = make("figure", `shot s${i}`);
    const photo = document.createElement("canvas");
    show(photo, shot, null);
    const ink = document.createElement("canvas");
    ink.className = "ink";
    [ink.width, ink.height] = SIZES[look];
    const paper = make("div", "paper");
    paper.append(photo, ink);
    figure.append(make("i", "tape"), paper, make("figcaption", "", shot.caption));
    figure.style.opacity = "0";
    return { figure, ink, shot, color: PENS[look][i]! };
  });
  layout.append(...figures.map(({ figure }) => figure));
  if (look === "booth") layout.append(make("p", "foot", drafts[who].names));
  const caption = make("p", "caption");
  const names = make("p", "ending", drafts[who].names);
  const flash = make("div", "flash");
  names.style.opacity = "0";
  stage.replaceChildren(make("p", "title", who === "ibu" ? "Diary langit buat Ibu" : "Diary langit kita berdua"));
  if (look === "digicam") {
    const camera = make("div", "body");
    const keys = make("div", "keys");
    keys.append(make("span", "zoom metal"), make("span", "pad metal"), make("span", "key metal"));
    camera.append(layout, keys);
    stage.append(camera);
  } else stage.append(layout);
  stage.append(caption, names, flash);
  return { layout, figures, caption, names, flash };
}

async function play() {
  const run = ++turn;
  again.hidden = true;
  player.hidden = false;
  document.documentElement.classList.add("playing");
  await document.fonts.ready;
  if (run !== turn) return;
  const list = shots();
  const { layout, figures, caption, names, flash } = buildStage(list);
  const box = stage.getBoundingClientRect();
  // How wide a photo gets while it is the only one, and where its middle is.
  const wide = { diary: 0.8, digicam: 0, booth: 0.88 }[look];
  const centre = { diary: 0.5, digicam: 0, booth: 0.42 }[look];
  try {
    for (const [i, { figure, ink, shot, color }] of figures.entries()) {
      const scale =
        look === "digicam" ? layout.clientWidth / figure.offsetWidth : (box.width * wide) / figure.offsetWidth;
      const inner =
        look === "digicam"
          ? [layout.clientWidth / 2, layout.clientHeight / 2]
          : [box.width / 2 - layout.offsetLeft, box.height * centre - layout.offsetTop];
      const dx = inner[0]! - figure.offsetLeft - figure.offsetWidth / 2;
      const dy = inner[1]! - figure.offsetTop - figure.offsetHeight / 2;
      const lean = look === "diary" ? [-5, 4, 3, -4][i]! : 0;
      const put = (p: number, grow = 1, twist = 0) => {
        figure.style.translate = `${mix(dx, 0, p)}px ${mix(dy, 0, p)}px`;
        figure.style.scale = String(mix(scale, 1, p) * grow);
        figure.style.rotate = `${mix(-lean / 3, lean, p) + twist}deg`;
      };
      const write = (p: number) => {
        ink.getContext("2d")!.clearRect(0, 0, ink.width, ink.height);
        pen(ink, shot.snap, color, p);
      };
      figure.style.zIndex = "5";
      if (look === "diary") {
        await tween(run, 420, (p) => {
          put(0, mix(1.3, 1, settle(p)), mix(i % 2 ? 9 : -9, 0, settle(p)));
          figure.style.opacity = String(Math.min(1, p * 2.5));
        });
      } else {
        put(0);
        caption.textContent = shot.caption;
        figure.style.opacity = "1";
        flash.style.opacity = "0.95";
        await tween(run, 420, (p) => (flash.style.opacity = String(0.95 * (1 - settle(p)))));
      }
      await tween(run, 1150, write);
      await tween(run, 750);
      caption.textContent = "";
      await tween(run, 520, (p) => put(glide(p)));
      figure.style.zIndex = "";
    }
    if (look === "booth") {
      const second = strip(list, "w", YELLOW);
      stage.insertBefore(second, layout);
      await tween(run, 800, (p) => {
        layout.style.rotate = `${-5 * glide(p)}deg`;
        layout.style.translate = `${-19 * glide(p)}cqw 0`;
        second.style.translate = `0 ${-115 * (1 - settle(p))}%`;
      });
    } else await tween(run, 500, (p) => (names.style.opacity = String(p)));
    again.hidden = false;
  } catch (error) {
    if (!(error instanceof Stopped)) throw error;
  }
}
function close() {
  turn++;
  player.hidden = true;
  document.documentElement.classList.remove("playing");
  $("#play").focus({ preventScroll: true });
}

const form = $<HTMLFormElement>("#maker");
const nameInput = $<HTMLInputElement>("#names");
function fillForm() {
  const { names, nights } = drafts[who];
  nameInput.value = names;
  all(".night", form).forEach((row, i) => {
    const night = nights[i]!;
    $("legend", row).textContent = MOMENTS[night.moment];
    $<HTMLInputElement>("input", row).value = night.date;
    $<HTMLSelectElement>("select", row).value = night.city;
  });
}
function readForm() {
  const draft = drafts[who];
  draft.names = nameInput.value.trim() || draft.names;
  all(".night", form).forEach((row, i) => {
    const night = draft.nights[i]!;
    const date = $<HTMLInputElement>("input", row);
    if (date.value && date.validity.valid) night.date = date.value;
    night.city = $<HTMLSelectElement>("select", row).value as CityName;
  });
}

function choose(next: Look) {
  // Someone comparing the forms stays at the form.
  const before = form.getBoundingClientRect().top;
  look = next;
  document.documentElement.dataset["look"] = look;
  history.replaceState(null, "", `#${look}`);
  for (const button of all("#switch button"))
    button.setAttribute("aria-pressed", String(button.dataset["to"] === look));
  if (before < innerHeight / 2) scrollBy({ top: form.getBoundingClientRect().top - before, behavior: "instant" });
  void paint();
  if (!player.hidden) void play();
}
function giveTo(next: TemplateId) {
  who = next;
  onScreen = who === "ibu" ? 0 : 2;
  document.documentElement.dataset["who"] = who;
  for (const button of all(".pick button")) button.setAttribute("aria-pressed", String(button.dataset["who"] === who));
  fillForm();
  void paint();
}
function flick(step: number) {
  onScreen = (onScreen + step + 4) % 4;
  void paint();
}

for (const input of all<HTMLInputElement>("input[type=date]", form))
  input.max = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
for (const button of all("#switch button")) button.onclick = () => choose(button.dataset["to"] as Look);
for (const button of all(".pick button")) button.onclick = () => giveTo(button.dataset["who"] as TemplateId);
for (const polaroid of all(".hero.diary .p"))
  polaroid.onclick = () => {
    const up = polaroid.classList.contains("up");
    for (const other of all(".hero.diary .p")) other.classList.remove("up");
    polaroid.classList.toggle("up", !up);
  };
for (const one of all(".hero.booth .strip"))
  one.onclick = () => {
    for (const other of all(".hero.booth .strip")) other.classList.toggle("front", other === one);
  };
all(".roll button").forEach((button, i) => (button.onclick = () => flick(i - onScreen)));
$("#shutter").onclick = () => {
  flick(1);
  if (!still.matches) $(".lcd .flash").animate({ opacity: [0.95, 0] }, { duration: 420, easing: "ease-out" });
};
$("#before").onclick = () => flick(-1);
$("#after").onclick = () => flick(1);
$("#wide").onclick = () => $(".lcd canvas").classList.remove("near");
$("#near").onclick = () => $(".lcd canvas").classList.add("near");
form.onchange = () => {
  readForm();
  void paint();
};
form.onsubmit = (event) => {
  event.preventDefault();
  readForm();
  void play();
};
again.onclick = () => void play();
$("#close").onclick = close;
addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !player.hidden) close();
  if ((event.target as HTMLElement).matches("input, select")) return;
  const next = LOOKS[+event.key - 1];
  if (next) choose(next);
});

const asked = location.hash.slice(1) as Look;
if (LOOKS.includes(asked)) look = asked;
giveTo("pasangan");
choose(look);
