// The photo session: one question per screen, a photo as soon as there is a date, and the price only after the video.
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
  HEIGHT,
  make,
  type Night,
  SAMPLES,
  settle,
  shots,
  show,
  still,
  strip,
  WIDTH,
  YELLOW,
} from "./kit";
import { pen } from "./film";

const STEPS = ["who", "which", "when", "shot", "names", "video", "pay"] as const;
type Step = (typeof STEPS)[number];
/** Which photo a step is about travels with the step, so the phone's back button finds the right one. */
type Place = { step: Step; slot: number; moment: MomentId };

const QUESTIONS = {
  first: { pasangan: "Malam apa yang paling kalian inget?", ibu: "Malam apa yang paling berarti buat Ibu?" },
  next: "Terus malam apa lagi?",
};
const ORDER: Record<TemplateId, MomentId[]> = {
  pasangan: ["jadian", "ketemu", "lahir_kamu", "lahir_aku", "rasa", "favorit", "nikah"],
  ibu: ["jadi_ibu", "lahir_ibu", "favorit"],
};
const MESSAGES: Record<TemplateId, string[]> = {
  pasangan: ["jauh dikit gak papa, langitnya masih sama", "sampe ketemu lagi ya", "makasih udah mau nungguin"],
  ibu: ["makasih udah jadi Ibuku", "kangen masakan Ibu", "doain aku terus ya Bu"],
};

const session = $("#session");
const root = document.documentElement;
const date = $<HTMLInputElement>("#s-date");
const city = $<HTMLSelectElement>("#s-city");
const names = $<HTMLInputElement>("#s-names");
const message = $<HTMLInputElement>("#s-message");
const viewer = createPlayer($("#s-stage"));

let who: TemplateId = "pasangan";
let nights: Night[] = [];
let place: Place = { step: "who", slot: 0, moment: "jadian" };
/** Goes up whenever the screen changes, so a countdown or a drawing that is still running stops itself. */
let visit = 0;
let choose: (who: TemplateId) => void = () => {};
let onClose: () => void = () => {};

const words = () => ({ names: names.value.trim(), message: message.value.trim() });

function go(step: Step, { slot, moment }: Partial<Omit<Place, "step">> = {}) {
  place = { step, slot: slot ?? place.slot, moment: moment ?? place.moment };
  history.pushState({ session: place }, "");
  render();
}
addEventListener("popstate", ({ state }) => {
  const back = (state as { session?: Place } | null)?.session;
  if (back && !session.hidden) {
    place = back;
    render();
  } else if (!session.hidden) hide();
});

function render() {
  const mine = ++visit;
  viewer.stop();
  for (const section of all("[data-step]", session)) section.hidden = section.dataset["step"] !== place.step;
  $("#bar").style.width = `${((STEPS.indexOf(place.step) + 1) / STEPS.length) * 100}%`;
  session.scrollTop = 0;
  SCREENS[place.step](mine);
  $(`[data-step=${place.step}] h2`, session).focus({ preventScroll: true });
}

const SCREENS: Record<Step, (mine: number) => void> = {
  who() {
    $("#whom").replaceChildren(
      ...(["pasangan", "ibu"] as const).map((id) => {
        const button = make("button") as HTMLButtonElement;
        button.type = "button";
        const mother = id === "ibu";
        const sample = shots(id, SAMPLES[id]).slice(0, 2);
        button.append(
          strip(sample, mother ? "w" : "k", mother ? YELLOW : "#fff", mother ? "ibu" : "berdua"),
          make("span", "", TEMPLATES[id].label),
        );
        button.onclick = () => {
          if (id !== who) nights = [];
          who = id;
          choose(id);
          go("which", { slot: 0 });
        };
        return button;
      }),
    );
  },

  async which(mine) {
    $("#which-title").textContent = place.slot ? QUESTIONS.next : QUESTIONS.first[who];
    const taken = nights.filter((_, i) => i !== place.slot).map(({ moment }) => moment);
    const cards = ORDER[who]
      .filter((id) => !taken.includes(id))
      .map((id) => {
        const button = make("button") as HTMLButtonElement;
        button.type = "button";
        const canvas = document.createElement("canvas");
        button.append(canvas, make("span", "", MOMENTS[id]));
        button.onclick = () => {
          go("when", { moment: id });
        };
        return { button, canvas, id };
      });
    $("#which").replaceChildren(...cards.map(({ button }) => button));
    for (const { canvas, id } of cards) {
      show(canvas, shots(who, [example(id)])[0]!, "#fff");
      // One photo per frame keeps the phone responsive.
      await frame();
      if (mine !== visit) return;
    }
  },

  when() {
    const night = nights[place.slot];
    $("#when-which").textContent = MOMENTS[place.moment];
    date.value = night?.date ?? "";
    // Most couples have more than one night in the same city.
    city.value = night?.city ?? nights.at(-1)?.city ?? "";
  },

  async shot(mine) {
    const night = nights[place.slot]!;
    const shot = shots(who, nights).find(({ caption }) => caption === MOMENTS[night.moment])!;
    const ink = $<HTMLCanvasElement>("#s-ink");
    const photo = $<HTMLCanvasElement>("#s-photo");
    const count = $("#count");
    const choices = $("#choices");
    choices.classList.remove("ready");
    $("#s-caption").textContent = MOMENTS[night.moment];
    $("#s-place").textContent = "";
    ink.width = WIDTH;
    ink.height = HEIGHT;
    photo.width = WIDTH;
    photo.height = HEIGHT;
    $("#more").hidden = nights.length >= Math.min(LIMITS.nights, ORDER[who].length);

    if (!still.matches)
      for (const number of ["3", "2", "1"]) {
        count.textContent = number;
        await new Promise((resolve) => setTimeout(resolve, 520));
        if (mine !== visit) return void (count.textContent = "");
      }
    count.textContent = "";
    show(photo, shot, null);
    if (!still.matches)
      $("[data-step=shot] .flash").animate({ opacity: [1, 0] }, { duration: 600, easing: "ease-out" });
    const start = performance.now();
    for (let p = 0; p < 1;) {
      await frame();
      if (mine !== visit) return;
      p = still.matches ? 1 : Math.min(1, Math.max(0, (performance.now() - start - 250) / 1300));
      ink.getContext("2d")!.clearRect(0, 0, WIDTH, HEIGHT);
      if (p > 0) pen(ink, shot.snap, "#fff", settle(p));
    }
    $("#s-place").textContent = `${CONSTELLATIONS[shot.snap.pick]} di atas ${night.city}, jam 8 malem`;
    choices.classList.add("ready");
  },

  names() {
    message.placeholder = "";
    $("#chips").replaceChildren(
      ...MESSAGES[who].map((text) => {
        const button = make("button", "", text) as HTMLButtonElement;
        button.type = "button";
        button.onclick = () => (message.value = text);
        return button;
      }),
    );
    names.placeholder = who === "ibu" ? "ibu & rani" : "rani & dimas";
    $("#s-proof").replaceChildren(strip(shots(who, nights), "k", "#fff", names.value || names.placeholder));
  },

  video() {
    void watch();
  },

  pay() {
    $("#s-said").textContent = "";
    $("#s-final").replaceChildren(strip(shots(who, nights), "w", YELLOW, words().names));
  },
};

async function watch() {
  $("#s-after").classList.remove("ready");
  if (await viewer.play(shots(who, nights), words())) $("#s-after").classList.add("ready");
}

$("#when").onsubmit = (event) => {
  event.preventDefault();
  nights[place.slot] = { moment: place.moment, date: date.value, city: city.value as CityName, example: false };
  go("shot");
};
$("#enough").onclick = () => go("names");
$("#more").onclick = () => go("which", { slot: nights.length });
$("#redo").onclick = () => go("when", { moment: nights[place.slot]!.moment });
names.oninput = () => {
  for (const name of all("#s-proof .names")) name.textContent = names.value || names.placeholder;
};
$("#naming").onsubmit = (event) => {
  event.preventDefault();
  go("video");
};
$("#s-want").onclick = () => go("pay");
$("#s-again").onclick = () => void watch();
$("#paying").onsubmit = (event) => {
  event.preventDefault();
  $("#s-said").textContent = "Halaman ini masih contoh, jadi belum bisa bayar.";
};

function hide() {
  visit++;
  viewer.stop();
  session.hidden = true;
  root.classList.remove("playing");
  onClose();
}
export function closeSession() {
  if (!session.hidden) hide();
}
$("#back").onclick = () => history.back();
$("#leave").onclick = hide;
addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeSession();
});

/** Opens where the visitor left off, or at the first question. */
export function openSession(pick: (who: TemplateId) => void, closed: () => void) {
  choose = pick;
  onClose = closed;
  date.max = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  session.hidden = false;
  root.classList.add("playing");
  if (nights.length) go("shot", { slot: nights.length - 1 });
  else go("who", { slot: 0 });
}
