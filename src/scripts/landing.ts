// The landing page: live preview, the order form and the trip to DOKU.
import { type OrderInput, type OrderReply, type ShopReply, SOURCE } from "../lib/api";
import { type CityName, CONSTELLATIONS, type Occasion, parseVideo, PRICE, type VideoRequest } from "../lib/video";
import { createSky, fontsReady } from "../sky/sky";
import { track, visitorId } from "./analytics";
import { byId } from "./dom";

const input = (id: string) => byId<HTMLInputElement>(id);
const select = (id: string) => byId<HTMLSelectElement>(id);

const form = byId<HTMLFormElement>("f");
const date = input("date");
const time = input("time");
const names = input("names");
const message = input("message");
const email = input("email");
const city = select("city");
const occasion = select("occasion");
const glow = select("glow");
const buy = byId<HTMLButtonElement>("buy");
const out = byId("out");

const sky = createSky(byId<HTMLCanvasElement>("sky"), { watermark: true });
const clean = createSky(document.createElement("canvas"));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let picked: VideoRequest["glow"] = "auto";

{
  const now = new Date();
  date.max = new Date(+now - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

// Campaign version. Ads point at /#2026.
if (location.hash === "#2026") {
  byId("h1").textContent = "Rewind langit ke malam favorit kalian di 2026";
  byId("lead").textContent =
    "Lagu yang sering kamu puter udah ada rekapnya, sekarang giliran malam kalian. Pilih tanggalnya, nanti langit malam ini diputer mundur sampe balik ke situ.";
  byId("dl").textContent = "Malam favorit kalian";
  date.value = "2026-02-14";
  occasion.value = "Malam favorit 2026" satisfies Occasion;
}

const request = (): VideoRequest => ({
  date: date.value,
  time: time.value || "20:00",
  city: city.value as CityName,
  occasion: occasion.value as Occasion,
  glow: picked,
  names: names.value.trim() || names.placeholder,
  message: message.value.trim() || message.placeholder,
});

const BUBBLES: Record<Occasion, (city: string) => string> = {
  Jadian: (c) => `ini langit ${c} di malam kita jadian`,
  "Ulang tahun": (c) => `ini langit ${c} di malam kamu lahir`,
  "Pertama ketemu": (c) => `ini langit ${c} pas kita pertama ketemu`,
  Nikah: (c) => `ini langit ${c} di malam kita nikah`,
  "Malam favorit 2026": (c) => `ini langit ${c} di malam favoritku sama kamu tahun ini`,
};

/** Redraws everything that shows the sky. Null while the date is unusable. */
function sync() {
  const video = request();
  const scene = sky.set(video);
  if (!scene) return null;
  clean.set(video);
  clean.still();
  glow.replaceChildren(...scene.up.map((id) => new Option(CONSTELLATIONS[id], id)), new Option("Gak usah", "none"));
  glow.value = scene.pick ?? "none";

  const thumb = byId<HTMLCanvasElement>("thumb");
  thumb.getContext("2d")?.drawImage(clean.canvas, 0, 0, thumb.width, thumb.height);
  const zoom = byId<HTMLCanvasElement>("zoom");
  const [x, y] = clean.spot();
  const r = 230;
  const cx = Math.min(1020 - r, Math.max(60 + r, x));
  const cy = Math.min(1195 - r, Math.max(235 + r, y + 25));
  zoom.getContext("2d")?.drawImage(clean.canvas, cx - r, cy - r, 2 * r, 2 * r, 0, 0, zoom.width, zoom.height);
  byId("b1").textContent = BUBBLES[video.occasion](video.city.toLowerCase());
  return { video, scene };
}

function play() {
  const drawn = sync();
  if (!drawn) return;
  if (calm) sky.still();
  else sky.play();
  return drawn.video;
}
function playAsked() {
  const video = play();
  if (video) track("sky_played", { occasion: video.occasion, city: video.city });
}

let debounce: ReturnType<typeof setTimeout> | undefined;
form.addEventListener("input", (event) => {
  out.textContent = "";
  // The email is not on the video, so typing it leaves the preview playing.
  if (event.target === email) return;
  if (event.target === glow) picked = glow.value as VideoRequest["glow"];
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    if (sync()) sky.still();
  }, 180);
});
byId("go").addEventListener("click", () => {
  if (!date.value) return date.focus();
  byId("langit").scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  playAsked();
});
byId("again").addEventListener("click", playAsked);
fontsReady().then(play);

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
  if (buy.disabled) return;
  if (!date.value) return complain("Tanggalnya diisi dulu ya.", date);
  if (!names.value.trim()) return complain("Nama kalian diisi dulu ya, biar muncul di videonya.", names);
  if (!email.value) return complain("Email kamu diisi dulu ya, buat bukti bayarnya.", email);
  if (!email.validity.valid) return complain(FAILURES.email, email);
  clearTimeout(debounce);
  const drawn = sync();
  // Send the constellation on screen, so the paid video is the one that was previewed.
  const video = drawn && parseVideo({ ...drawn.video, glow: drawn.scene.pick ?? "none" });
  if (!video) return complain(`Tanggalnya dicek lagi ya, cuma bisa dari ${date.min.slice(0, 4)} sampe hari ini.`, date);
  sky.still();

  out.textContent = "";
  buy.disabled = true;
  buy.textContent = "Bentar ya...";
  track("order_started", { occasion: video.occasion, city: video.city, price: PRICE });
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
