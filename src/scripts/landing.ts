// The landing page: which nights, the photos and video of them, the order form and the trip to DOKU.
import { type OrderInput, type OrderReply, type ShopReply, SOURCE } from "../lib/api";
import {
  type CityName,
  CONSTELLATIONS,
  type FrameId,
  LIMITS,
  type MomentId,
  MOMENTS,
  type Night,
  parseVideo,
  PRICE,
  type TemplateId,
  TEMPLATES,
  type VideoRequest,
} from "../lib/video";
import { context, paintSwatch, printStrip, sticker, type StickerId } from "../sky/booth";
import { placePhoto } from "../sky/photo";
import { createSky, fontsReady } from "../sky/sky";
import { track, visitorId } from "./analytics";
import { byId } from "./dom";

const input = (id: string) => byId<HTMLInputElement>(id);

const top = byId("top");
const form = byId<HTMLFormElement>("f");
const rows = byId("rows");
const names = input("names");
const message = input("message");
const email = input("email");
const buy = byId<HTMLButtonElement>("buy");
const out = byId("out");
const preview = byId<HTMLCanvasElement>("sky");

const sky = createSky(preview, { watermark: true });
const clean = createSky(document.createElement("canvas"));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `example` nights still have our date, not the buyer's. They can be watched but not bought. */
type Draft = Night & { example: boolean };

/** Today in the visitor's own calendar, moved by some days, as YYYY-MM-DD. */
const day = (offset = 0) => {
  const now = new Date();
  now.setDate(now.getDate() + offset);
  return new Date(+now - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
const EXAMPLES: Record<MomentId, [date: string, city: CityName]> = {
  lahir_kamu: ["2003-05-12", "Surabaya"],
  lahir_aku: ["2002-09-30", "Medan"],
  ketemu: ["2024-08-17", "Yogyakarta"],
  rasa: ["2024-11-02", "Yogyakarta"],
  jadian: ["2025-02-14", "Yogyakarta"],
  nikah: ["2026-06-20", "Bandung"],
  favorit: ["2026-05-01", "Jakarta"],
  lahir_ibu: ["1975-08-20", "Solo"],
  jadi_ibu: ["2004-11-28", "Jakarta"],
  ketemu_lagi: [day(50), "Yogyakarta"],
};
const example = (moment: MomentId): Draft => {
  const [date, city] = EXAMPLES[moment];
  return { moment, date, city, time: "20:00", glow: "auto", example: true };
};
/** Each template keeps its own nights, so switching back and forth loses nothing. */
const drafts: Record<TemplateId, Draft[]> = {
  pasangan: [example("lahir_kamu"), example("lahir_aku"), example("jadian")],
  ibu: [example("lahir_ibu"), example("jadi_ibu")],
};
const PLACEHOLDERS: Record<TemplateId, { names: string; message: string }> = {
  pasangan: { names: "Rani & Dimas", message: "jauh dikit gak papa, langitnya masih sama" },
  ibu: { names: "Ibu & Rani", message: "makasih udah jadi Ibuku" },
};

/** The frame each gift starts with, until the visitor picks one. */
const FRAME: Record<TemplateId, FrameId> = { pasangan: "pink", ibu: "biru" };
let framed: FrameId | null = null;

let template: TemplateId = top.dataset.template === "ibu" ? "ibu" : "pasangan";

const request = (): VideoRequest => ({
  template,
  frame: framed ?? FRAME[template],
  names: names.value.trim() || names.placeholder,
  message: message.value.trim() || message.placeholder,
  nights: drafts[template],
});
/** What analytics may know about a request. */
const about = ({ template, frame, nights }: VideoRequest) => ({
  template,
  frame,
  nights: nights.length,
  city: nights[0]!.city,
});

const isAhead = ({ moment }: Night) => moment === "ketemu_lagi";
const rowOf = (moment: MomentId) => rows.querySelector<HTMLFieldSetElement>(`[data-moment="${moment}"]`);
const copyOf = (id: string) =>
  (byId<HTMLTemplateElement>(id).content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;

/** Redraws everything that shows the sky. Null while a date is unusable. */
function sync() {
  const video = request();
  const scene = sky.set(video);
  if (!scene) return null;

  for (const { moment, photo, stamp, up, pick } of scene.stops) {
    const row = moment && rowOf(moment);
    if (!row) continue;
    placePhoto(context(row.querySelector("canvas")!), photo, stamp, [0, 0, 400, 400]);
    const glow = row.querySelector<HTMLSelectElement>("[name=glow]")!;
    glow.replaceChildren(...up.map((id) => new Option(CONSTELLATIONS[id], id)), new Option("Gak usah", "none"));
    glow.value = pick ?? "none";
  }

  // The strips at the top never carry the buyer's names. Those come on the video.
  const show = (id: string, frame: FrameId) => {
    const print = printStrip(scene.stops, PLACEHOLDERS[template].names, "Sky Rewind", frame);
    const canvas = byId<HTMLCanvasElement>(id);
    canvas.width = print.width;
    canvas.height = print.height;
    context(canvas).drawImage(print, 0, 0);
  };
  show("strip-front", video.frame);
  show("strip-back", video.frame === "putih" ? "pink" : "putih");
  byId("seconds").textContent = String(Math.round(scene.duration));

  clean.set(video);
  clean.still();
  const thumb = byId<HTMLCanvasElement>("thumb");
  context(thumb).drawImage(clean.canvas, 0, 0, thumb.width, thumb.height);

  // The newest night that has happened is the one the page talks about.
  const stop = scene.stops.findLast(({ moment }) => moment && moment !== "ketemu_lagi")!;
  const zoom = byId<HTMLCanvasElement>("zoom");
  placePhoto(context(zoom), stop.photo, stop.stamp, [0, 0, zoom.width, zoom.height]);
  byId("zoom-caption").textContent = `${stop.caption}, ${stop.pick ? CONSTELLATIONS[stop.pick] : stop.date}`;
  const city = video.nights.find(({ moment }) => moment === stop.moment)!.city.toLowerCase();
  byId("said").textContent = `${template === "ibu" ? "Bu, " : ""}ini langit ${city} di ${stop.caption}`;
  return { video, scene };
}

function buildRow(night: Draft) {
  const row = copyOf("row");
  row.dataset.moment = night.moment;
  row.querySelector("legend")!.textContent = MOMENTS[night.moment];
  const field = <T extends HTMLInputElement | HTMLSelectElement>(name: string) =>
    row.querySelector<T>(`[name=${name}]`)!;
  const date = field<HTMLInputElement>("date");
  date.min = isAhead(night) ? day(1) : `${LIMITS.firstYear}-01-01`;
  date.max = isAhead(night) ? day(LIMITS.yearsAhead * 365) : day();
  date.value = night.date;
  field("city").value = night.city;
  field("time").value = night.time;

  const note = row.querySelector<HTMLElement>("[data-example]")!;
  note.hidden = !night.example;
  row.addEventListener("input", ({ target }) => {
    const { name, value } = target as HTMLInputElement;
    if (name === "date") {
      night.date = value;
      night.example = false;
      note.hidden = true;
    } else if (name === "city") night.city = value as CityName;
    else if (name === "time") night.time = value || "20:00";
    else if (name === "glow") night.glow = value as Night["glow"];
  });

  const remove = row.querySelector<HTMLButtonElement>("[data-remove]")!;
  remove.setAttribute("aria-label", `Hapus ${MOMENTS[night.moment]}`);
  // The video needs at least one night that has happened.
  remove.hidden = !isAhead(night) && drafts[template].filter((other) => !isAhead(other)).length === 1;
  remove.addEventListener("click", () => {
    drafts[template] = drafts[template].filter((other) => other !== night);
    showNights();
    redraw();
  });
  return row;
}

/** Rebuilds the list after a night was added or removed, or the template changed. */
function showNights() {
  const nights = drafts[template];
  const offered: readonly MomentId[] = TEMPLATES[template].moments;
  nights.sort((a, b) => offered.indexOf(a.moment) - offered.indexOf(b.moment));
  rows.replaceChildren(...nights.map(buildRow));

  const full = nights.filter((night) => !isAhead(night)).length >= LIMITS.nights;
  const free = offered.filter((id) => !nights.some(({ moment }) => moment === id));
  byId("full").hidden = !full;
  byId("add").replaceChildren(
    ...free.map((moment) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.add = moment;
      button.disabled = full && moment !== "ketemu_lagi";
      button.textContent = `+ ${MOMENTS[moment]}`;
      button.addEventListener("click", () => {
        nights.push(example(moment));
        showNights();
        redraw();
        rowOf(moment)?.querySelector<HTMLInputElement>("[name=date]")?.focus();
      });
      return button;
    }),
  );
}

function redraw() {
  if (sync()) sky.still();
}

const choices = [...byId("template").querySelectorAll("button")];
function useTemplate(next: TemplateId) {
  template = next;
  top.dataset.template = next;
  for (const choice of choices) choice.setAttribute("aria-pressed", String(choice.value === next));
  names.placeholder = PLACEHOLDERS[next].names;
  message.placeholder = PLACEHOLDERS[next].message;
  form.querySelector<HTMLInputElement>(`[name=frame][value=${framed ?? FRAME[next]}]`)!.checked = true;
  out.textContent = "";
  showNights();
}
for (const choice of choices)
  choice.addEventListener("click", () => {
    useTemplate(choice.value as TemplateId);
    redraw();
  });

function play() {
  const drawn = sync();
  if (!drawn) return;
  if (calm) sky.still();
  else sky.play();
  return drawn.video;
}
function playAsked() {
  const video = play();
  if (video) track("sky_played", about(video));
}

let debounce: ReturnType<typeof setTimeout> | undefined;
form.addEventListener("input", (event) => {
  out.textContent = "";
  // The email is not on the video, so typing it leaves the preview playing.
  if (event.target === email) return;
  const { name, value } = event.target as HTMLInputElement;
  if (name === "frame") framed = value as FrameId;
  clearTimeout(debounce);
  debounce = setTimeout(redraw, 180);
});

/** The first night whose date is empty or out of range. */
const wrongDate = () =>
  [...rows.querySelectorAll<HTMLInputElement>("[name=date]")].find((date) => !date.reportValidity());

// The preview plays by itself once, when the visitor first gets to it.
const arrival = new IntersectionObserver(
  ([entry]) => {
    if (!entry?.isIntersecting) return;
    arrival.disconnect();
    play();
  },
  { threshold: 0.4 },
);
byId("go").addEventListener("click", () => {
  if (wrongDate()) return;
  arrival.disconnect();
  byId("pesen").scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  playAsked();
});
byId("again").addEventListener("click", playAsked);

for (const swatch of document.querySelectorAll<HTMLCanvasElement>("[data-frame]"))
  paintSwatch(swatch, swatch.dataset.frame as FrameId);
for (const canvas of document.querySelectorAll<HTMLCanvasElement>("[data-sticker]"))
  sticker(context(canvas), canvas.dataset.sticker as StickerId, 88, 86, 146, -0.15);

useTemplate(template);
redraw();
fontsReady().then(() => {
  redraw();
  arrival.observe(preview);
});

/** Where this visit came from. The first answer is kept for the whole tab session. */
function visitSource() {
  const params = new URLSearchParams(location.search);
  const fresh = [params.get("utm_source"), params.get("utm_content")]
    .filter(Boolean)
    .join("/")
    .toLowerCase()
    .replace(/[^a-z0-9/_-]/g, "")
    .slice(0, 48);
  try {
    const kept = sessionStorage.getItem("source");
    if (kept && SOURCE.test(kept)) return kept;
    if (fresh) sessionStorage.setItem("source", fresh);
  } catch {
    // Private windows can refuse storage. This visit's own address still counts.
  }
  return fresh || "direct";
}
const source = visitSource();

const label = buy.textContent;
/** Null until /api/shop has answered. */
let open: boolean | null = null;
function showBuy() {
  buy.disabled = open !== true;
  buy.textContent = open === false ? "Sebentar lagi dibuka" : label;
}
fetch("/api/shop")
  .then(async (response) => {
    if (!response.ok) throw new Error(String(response.status));
    const shop = (await response.json()) as ShopReply;
    open = shop.open;
    byId("test-note").hidden = !shop.test;
  })
  // Unknown is not closed. The order route still says no when the shop is shut.
  .catch(() => (open = true))
  .finally(showBuy);
addEventListener("pageshow", (event) => {
  if (event.persisted) showBuy();
});

type Failure = Extract<OrderReply, { error: string }>["error"] | "network";
const FAILURES: Record<Failure, string> = {
  video: "Ada isian yang belum pas. Cek lagi tanggal, nama, sama pesannya ya.",
  email: "Emailnya dicek lagi ya, kayaknya ada yang salah.",
  busy: "Lagi rame banget nih. Tunggu sebentar terus coba lagi ya.",
  doku: "Halaman bayar DOKU lagi gak bisa dibuka. Coba lagi bentar ya.",
  closed: "Pembayarannya lagi ditutup dulu. Coba lagi nanti ya.",
  network: "Gak bisa nyambung ke server. Cek internet kamu terus coba lagi ya.",
};

function complain(text: string, field: HTMLElement) {
  out.textContent = text;
  field.focus();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (buy.disabled || wrongDate()) return;
  const untouched = drafts[template].find((night) => night.example);
  if (untouched)
    return complain(
      `Tanggal buat ${MOMENTS[untouched.moment]} masih contoh, ganti dulu ya.`,
      rowOf(untouched.moment)!.querySelector<HTMLInputElement>("[name=date]")!,
    );
  if (!names.value.trim()) return complain("Namanya diisi dulu ya, biar muncul di videonya.", names);
  if (!email.value) return complain("Email kamu diisi dulu ya, buat bukti bayarnya.", email);
  if (!email.validity.valid) return complain(FAILURES.email, email);
  clearTimeout(debounce);
  const drawn = sync();
  // Send the constellations on screen, so the paid video is the one that was previewed.
  const video =
    drawn &&
    parseVideo(
      {
        ...drawn.video,
        nights: drawn.video.nights.map((night) => ({
          ...night,
          glow: drawn.scene.stops.find(({ moment }) => moment === night.moment)?.pick ?? "none",
        })),
      },
      { fresh: true },
    );
  if (!video) return complain(FAILURES.video, buy);
  sky.still();

  out.textContent = "";
  buy.disabled = true;
  buy.textContent = "Bentar ya...";
  track("order_started", { ...about(video), price: PRICE });
  const order: OrderInput = { video, email: email.value, source, visitor: visitorId() };
  let failure: Failure = "network";
  try {
    const response = await fetch("/api/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(order),
    });
    const reply = (await response.json()) as OrderReply;
    if ("url" in reply) return location.assign(reply.url);
    if (Object.hasOwn(FAILURES, reply.error)) failure = reply.error;
  } catch {
    // No connection, or an answer that is not JSON.
  }
  track("order_failed", { reason: failure });
  if (failure === "closed") open = false;
  showBuy();
  out.textContent = FAILURES[failure];
});
