// A throwaway landing page in the Photobox look, to agree on before the real one is rebuilt.
// Delete src/looks and src/pages/looks.astro after that. film.ts, the photos, moves on to the real page.
import {
  type CityName,
  CONSTELLATIONS,
  LIMITS,
  type MomentId,
  MOMENTS,
  type TemplateId,
  TEMPLATES,
} from "../lib/video";
import {
  $,
  all,
  createPlayer,
  example,
  frame,
  make,
  type Night,
  SAMPLES,
  shots,
  show,
  still,
  strip,
  WORDS,
  YELLOW,
} from "./kit";
import { closeSession, openSession } from "./session";

/** The visitor starts with one night, so there is one thing to change. */
const drafts: Record<TemplateId, Night[]> = { pasangan: [example("jadian")], ibu: [example("lahir_ibu")] };
const NEXT: Record<TemplateId, MomentId[]> = {
  pasangan: ["jadian", "lahir_kamu", "lahir_aku", "ketemu", "favorit"],
  ibu: ["lahir_ibu", "jadi_ibu", "favorit"],
};

let who: TemplateId = "pasangan";
let current = 0;

// The top of the page and the chat
let painting = 0;
async function paintHero() {
  const mine = ++painting;
  const list = shots(who, SAMPLES[who]);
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
  while (sampleSeen && (await sampler.play(shots(who, SAMPLES[who]), WORDS[who]))) {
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
  const list = shots(who, nights);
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
  $("#proof").replaceChildren(strip(shots(who, drafts[who]), "w", YELLOW, words().names));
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
  if (await viewer.play(shots(who, drafts[who]), words())) $("#after").classList.add("ready");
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

// The two versions to compare: one long page, or a short page that opens a photo session.
type Flow = "session" | "page";
function useFlow(flow: Flow) {
  document.documentElement.dataset["flow"] = flow;
  for (const button of all("#switch button"))
    button.setAttribute("aria-pressed", String(button.dataset["flow"] === flow));
}
for (const button of all("#switch button"))
  button.onclick = () => {
    closeSession();
    useFlow(button.dataset["flow"] as Flow);
    scrollTo({ top: 0, behavior: "instant" });
  };
for (const button of all("[data-start]"))
  button.onclick = () => {
    sampler.stop();
    openSession(giveTo, () => {
      if (sampleSeen) void loopSample();
    });
  };
useFlow("session");
