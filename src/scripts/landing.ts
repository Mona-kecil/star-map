// The memory-builder landing page: prompts, night timeline, on-device preview, and DOKU checkout (or private MP4 mode).
import { type OrderInput, type OrderReply, type ShopReply, SOURCE, videoPath } from "../lib/api";
import {
  blankDraft,
  CITIES,
  type CityName,
  defaultMessage,
  defaultTitle,
  draftToRequest,
  formatDateId,
  hasUsableBirth,
  isCity,
  isDate,
  isSure,
  isWho,
  LIMITS,
  moonPhaseId,
  nightDate,
  type PickNight,
  type Sure,
  WHO,
  type WhoId,
} from "../lib/video";
import { track, visitorId } from "./analytics";
import { age, type Cue, cues, hasSecretStar, moonSvg, whenLabel } from "./cues";
import { byId } from "./dom";
import { clearDraft, clearSavedVideos, loadDraft, loadSavedVideo, saveDraft, saveVideoBlob } from "./storage";

const now = new Date();
const today = now.toISOString().slice(0, 10);
const params = new URLSearchParams(location.search);
const untukParam = params.get("untuk");
const paidCode = params.get("k")?.trim() ?? "";

const fallbackWho: WhoId = isWho(untukParam) ? untukParam : "aku";
const draft = loadDraft(fallbackWho);
if (isWho(untukParam) && !draft.born) draft.who = untukParam;

let openPickId = "";
let shop: ShopReply | null = null;
let paying = false;

type Studio = Awaited<ReturnType<(typeof import("../sky/studio"))["open"]>>;
let studio: Studio | null = null;
let job: AbortController | null = null;
let busy = false;
let file: Blob | null = null;

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] ?? ch);

const setStatus = (text: string) => {
  byId("status").textContent = text;
};

const cityOptions = (selected: CityName) =>
  Object.keys(CITIES)
    .map((name) => `<option value="${esc(name)}"${name === selected ? " selected" : ""}>${esc(name)}</option>`)
    .join("");

function renderEditor(pick: PickNight) {
  const seg = (value: Sure, label: string) =>
    `<button type="button" data-sure="${value}" aria-pressed="${pick.sure === value}">${label}</button>`;
  const field =
    pick.sure === "tanggal"
      ? `<input type="date" data-f="date" aria-label="Tanggal" value="${pick.date}" min="${draft.born}" max="${today}" />`
      : pick.sure === "bulan"
        ? `<input type="month" data-f="date" aria-label="Bulan" value="${pick.date.slice(0, 7)}" max="${today.slice(0, 7)}" />`
        : `<input type="number" data-f="date" aria-label="Tahun" value="${pick.date.slice(0, 4)}" min="${draft.born.slice(0, 4)}" max="${today.slice(0, 4)}" />`;
  const tip =
    pick.sure === "tanggal"
      ? ""
      : pick.sure === "bulan"
        ? "Nggak apa-apa. Videonya bakal nunjukin bulan di tiap malam sepanjang bulan itu."
        : "Nggak apa-apa. Langitnya pakai pertengahan tahun itu, ditulis “sekitar”, dan bulannya nggak kami tebak.";
  return `<div class="edit" data-id="${esc(pick.id)}">
    <label>Nama malamnya<input data-f="caption" maxlength="${LIMITS.caption}" value="${esc(pick.caption)}" /></label>
    <div class="seg" role="group" aria-label="Seberapa ingat">${seg("tanggal", "Inget tanggalnya")}${seg("bulan", "Kira-kira bulannya")}${seg("tahun", "Cuma tahunnya")}</div>
    <div class="two">${field}<select data-f="city" aria-label="Kota">${cityOptions(pick.city)}</select></div>
    ${tip ? `<p class="tip">${tip}</p>` : ""}
    <label>Satu hal kecil yang masih diinget<input data-f="note" maxlength="${LIMITS.note}" value="${esc(pick.note)}" placeholder="${pick.soft ? "boleh dikosongin" : "bau hujan, lagu di radio, siapa di sebelahmu"}" /></label>
    <div class="row"><button type="button" class="gold" data-act="done">Simpan malam ini</button><button type="button" class="text" data-act="drop">Hapus</button></div>
  </div>`;
}

function stale() {
  if (busy) return;
  studio?.stop();
  studio = null;
  file = null;
  byId("stage").hidden = true;
  byId("saved").hidden = true;
  setStatus("");
}

function syncReturnLinks(usable: boolean) {
  const showReturn = Boolean(paidCode && usable);
  const href = paidCode ? videoPath(encodeURIComponent(paidCode)) : "/";
  for (const id of ["return-video", "stage-return"] as const) {
    const link = byId<HTMLAnchorElement>(id);
    link.href = href;
    link.hidden = !showReturn;
  }
}

function syncShop() {
  const checkout = byId<HTMLFormElement>("checkout");
  const privateMode = byId("private-mode");
  const buy = byId<HTMLButtonElement>("buy");
  const testNote = byId("test-note");
  if (!shop) {
    checkout.hidden = true;
    privateMode.hidden = true;
    return;
  }
  if (shop.open) {
    checkout.hidden = Boolean(paidCode);
    privateMode.hidden = true;
    testNote.hidden = !shop.test;
    buy.disabled = paying;
    buy.textContent = paying ? "Bentar ya..." : `Bayar ${shop.price / 1000}rb`;
  } else {
    checkout.hidden = true;
    privateMode.hidden = false;
  }
}

function draw() {
  saveDraft(draft);
  stale();
  const you = WHO[draft.who].pronoun;
  const ok = hasUsableBirth(draft.born, now);
  byId("who").innerHTML = (Object.keys(WHO) as WhoId[])
    .map((w) => `<button type="button" data-who="${w}" aria-pressed="${w === draft.who}">${WHO[w].label}</button>`)
    .join("");
  byId("bornlabel").textContent =
    draft.who === "aku" ? "Kamu lahir kapan?" : `${you === "dia" ? "Dia" : you} lahir kapan?`;
  syncReturnLinks(ok);

  if (!ok) {
    byId("birth").innerHTML = `<p class="tip">Isi tanggal lahir dulu, nanti langitnya langsung muncul.</p>`;
    byId("rest").hidden = true;
    return;
  }
  byId("rest").hidden = false;

  const birth = nightDate(draft.born, draft.city);
  const phase = moonPhaseId(birth);
  byId("birth").innerHTML =
    `${moonSvg(birth, 84)}<div><p class="big">${formatDateId(draft.born, { weekday: "long" })} malam, ${phase.label}</p><p class="sub">Ini bulan di malam ${you} lahir. ${Math.round(phase.fraction * 100)}% wajahnya terang.</p></div>`;

  const allCues = cues(draft, now);
  const pages = Math.max(1, Math.ceil(allCues.length / 3));
  const shown = allCues.slice((draft.page % pages) * 3, (draft.page % pages) * 3 + 3);
  byId("cues").innerHTML =
    shown
      .map((c) => {
        const icon =
          c.date && c.sure === "tanggal" && c.id !== "anak"
            ? moonSvg(nightDate(c.date, draft.city, c.hour), 40, c.id.startsWith("e"))
            : `<span class="dot"></span>`;
        const meta =
          c.date && (c.id.startsWith("e") || /^\d/.test(c.id))
            ? `${c.sure === "bulan" ? formatDateId(c.date, { month: "long", year: "numeric" }) : formatDateId(c.date, { day: "numeric", month: "long", year: "numeric" })} · ${you} umur ${age(draft.born, c.date)}`
            : "tanggalnya bisa kira-kira";
        const cta = draft.who === "aku" ? "Aku inget!" : "Ini penting";
        return `<li><div class="face">${icon}</div><div class="body"><p class="meta">${meta}</p><p class="name">${esc(c.title)}</p><p class="ask">${esc(c.ask)}</p></div><button type="button" class="yes" data-cue="${esc(c.id)}">${cta}</button></li>`;
      })
      .join("") || `<li class="none">Semua pancingannya udah kepakai. Tulis malammu sendiri di bawah.</li>`;
  byId<HTMLButtonElement>("more").hidden = pages < 2;

  const openPick = draft.picks.find((p) => p.id === openPickId);
  byId("editor").innerHTML = openPick ? renderEditor(openPick) : "";

  const sorted = [...draft.picks].sort((a, b) => a.date.localeCompare(b.date));
  const row = (d: string, cap: string, sub: string, id: string, city: CityName, exact = true, hour?: string) =>
    `<li>${exact ? moonSvg(nightDate(d, city, hour), 34, id.startsWith("e")) : `<span class="dot"></span>`}<div><p class="name">${esc(cap)}</p><p class="meta">${sub}</p></div>${id ? `<button type="button" class="text" data-edit="${esc(id)}">Ubah</button>` : ""}</li>`;
  byId("line").innerHTML =
    row(
      draft.born,
      draft.who === "aku" ? "malam aku lahir" : `malam ${you} lahir`,
      `${formatDateId(draft.born, { day: "numeric", month: "long", year: "numeric" })}, ${draft.city}`,
      "",
      draft.city,
    ) +
    sorted
      .map((p) =>
        row(
          p.date,
          p.caption || "malam tanpa nama",
          `${whenLabel(p)}, ${p.city}${p.note ? ` · “${esc(p.note)}”` : ""}`,
          p.id,
          p.city,
          p.sure === "tanggal",
          p.hour,
        ),
      )
      .join("");

  const totalNights = draft.picks.length + 1;
  byId("count").textContent =
    totalNights < 3
      ? `${totalNights} malam. Paling enak ditonton 4 sampai 6.`
      : totalNights <= 6
        ? `${totalNights} malam. Pas.`
        : `${totalNights} malam. Videonya bakal agak panjang.`;

  byId("secret").innerHTML = hasSecretStar(draft, now)
    ? `<b>Ada rahasianya.</b> Salah satu bintang di videonya nyimpen cerita soal umur ${you}. Tonton sampai habis ya.`
    : "";

  byId<HTMLInputElement>("title").placeholder = defaultTitle(draft.who);
  byId<HTMLInputElement>("message").placeholder = defaultMessage(draft.who);
  byId<HTMLButtonElement>("hard").hidden = draft.picks.some((p) => p.soft);
}

function startPick(cue: Partial<Cue> & { id: string }) {
  const defaultDate = cue.date && cue.date < today ? cue.date : `${today.slice(0, 4)}-01-01`;
  const pick: PickNight = {
    id: cue.id,
    caption: cue.caption ?? "",
    sure: cue.sure ?? "tanggal",
    date: defaultDate < draft.born ? draft.born : defaultDate,
    city: draft.city,
    note: "",
    ...(cue.hour ? { hour: cue.hour } : {}),
    ...(cue.soft ? { soft: true } : {}),
  };
  draft.picks.push(pick);
  openPickId = cue.id;
  draw();
  byId("editor").querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  byId("editor").scrollIntoView({ block: "center", behavior: "smooth" });
}

// ---- preview, checkout, and private-mode encoding ----

async function see() {
  if (busy) return;
  const req = draftToRequest(draft, now);
  if (!req) return;
  busy = true;
  const seeBtn = byId<HTMLButtonElement>("see");
  seeBtn.disabled = true;
  setStatus("Nyalain bintangnya dulu...");
  try {
    studio ??= await (await import("../sky/studio")).open(byId<HTMLCanvasElement>("sky"), req);
    byId("stage").hidden = false;
    syncShop();
    byId("stage").scrollIntoView({ block: "center", behavior: "smooth" });
    setStatus("");
    track("sky_played", { who: draft.who, nights: req.nights.length, city: draft.city });
    studio.play(() => setStatus(shop?.open === false ? "Udah selesai. Mau disimpan?" : "Udah selesai."));
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Langitnya gagal dibuka. Coba lagi.");
  } finally {
    busy = false;
    seeBtn.disabled = false;
  }
}

function replay() {
  if (busy || !studio) return;
  setStatus("");
  studio.play(() => setStatus(shop?.open === false ? "Udah selesai. Mau disimpan?" : "Udah selesai."));
}

const movie = () => new File([file!], "sky-rewind.mp4", { type: "video/mp4" });

function showSaved(words: string) {
  setStatus(words);
  byId("saved").hidden = false;
  byId<HTMLButtonElement>("share").hidden = !navigator.canShare?.({ files: [movie()] });
}

async function makeVideo() {
  if (busy || !studio) return;
  busy = true;
  job = new AbortController();
  const bar = byId<HTMLProgressElement>("bar");
  const makeBtn = byId<HTMLButtonElement>("make");
  const cancelBtn = byId<HTMLButtonElement>("cancel");
  makeBtn.disabled = true;
  bar.value = 0;
  bar.hidden = false;
  cancelBtn.hidden = false;
  setStatus("Videonya lagi dibikin di HP kamu. Jangan tutup halaman ini dulu.");
  try {
    file = await studio.save((p) => {
      bar.value = p;
    }, job.signal);
    if (file) {
      await saveVideoBlob(file, "last");
      showSaved(`Jadi! ${(file.size / 1e6).toFixed(0)} MB. Simpan sekarang ya, kami nggak punya salinannya.`);
    } else {
      setStatus("Dibatalin.");
    }
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Videonya gagal dibikin. Coba lagi.");
  } finally {
    busy = false;
    makeBtn.disabled = false;
    bar.hidden = true;
    cancelBtn.hidden = true;
  }
}

function downloadVideo() {
  if (!file) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "sky-rewind.mp4";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  track("video_saved", { way: "download" });
}

async function shareVideo() {
  if (!file) return;
  try {
    await navigator.share({ files: [movie()] });
    track("video_saved", { way: "share" });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return;
    downloadVideo();
  }
}

async function forget() {
  if (!confirm("Hapus semua malam dan video dari browser ini? Ini nggak bisa dibalikin.")) return;
  job?.abort();
  studio?.stop();
  clearDraft();
  await clearSavedVideos();
  Object.assign(draft, blankDraft());
  location.reload();
}

/** Where this visit came from. Kept for the tab session. */
function visitSource(): string {
  const raw = params.get("src")?.trim().toLowerCase() ?? "";
  const cleaned = raw.replace(/[^a-z0-9/_-]/g, "").slice(0, 48);
  let fresh = cleaned && SOURCE.test(cleaned) ? cleaned : "";
  if (!fresh && document.referrer) {
    try {
      const ref = new URL(document.referrer);
      if (ref.origin !== location.origin) {
        const host = ref.hostname
          .replace(/^www\./, "")
          .toLowerCase()
          .replace(/[^a-z0-9/_-]/g, "")
          .slice(0, 48);
        if (host && SOURCE.test(host)) fresh = host;
      }
    } catch {
      // Ignore malformed referrer.
    }
  }
  try {
    const kept = sessionStorage.getItem("source");
    if (kept && SOURCE.test(kept)) return kept;
    if (fresh) sessionStorage.setItem("source", fresh);
  } catch {
    // Private windows can refuse storage.
  }
  return fresh || "direct";
}
const source = visitSource();

type Failure = Extract<OrderReply, { error: string }>["error"] | "network";
const FAILURES: Record<Failure, string> = {
  email: "Emailnya dicek lagi ya, kayaknya ada yang salah.",
  busy: "Lagi rame banget nih. Tunggu sebentar terus coba lagi ya.",
  doku: "Halaman bayar DOKU lagi nggak bisa dibuka. Coba lagi bentar ya.",
  closed: "Pembayarannya lagi ditutup dulu. Coba lagi nanti ya.",
  network: "Nggak bisa nyambung ke server. Cek internet kamu terus coba lagi ya.",
};

byId<HTMLFormElement>("checkout").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!shop?.open || paying) return;
  const emailField = byId<HTMLInputElement>("email");
  const email = emailField.value.trim();
  if (!email) {
    setStatus("Email kamu diisi dulu ya, buat bukti bayarnya.");
    emailField.focus();
    return;
  }
  if (!emailField.validity.valid) {
    setStatus(FAILURES.email);
    emailField.focus();
    return;
  }
  const req = draftToRequest(draft, now);
  if (!req) return;
  saveDraft(draft);
  studio?.stop();

  paying = true;
  setStatus("");
  syncShop();
  track("order_started", { who: draft.who, nights: req.nights.length, city: draft.city, price: shop.price });

  const order: OrderInput = { email, source, visitor: visitorId() };
  let failure: Failure = "network";
  try {
    const response = await fetch("/api/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(order),
    });
    const reply = (await response.json()) as OrderReply;
    if ("url" in reply) {
      location.assign(reply.url);
      return;
    }
    if (Object.hasOwn(FAILURES, reply.error)) failure = reply.error;
  } catch {
    // Network failure or non-JSON response.
  }
  paying = false;
  track("order_failed", { reason: failure });
  if (failure === "closed" && shop) shop = { ...shop, open: false };
  syncShop();
  setStatus(FAILURES[failure]);
});

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLElement>("button");
  if (!button) return;
  const data = button.dataset;
  const activePick = draft.picks.find((x) => x.id === openPickId);
  if (data["who"] && isWho(data["who"])) {
    draft.who = data["who"];
    draft.page = 0;
    draw();
  } else if (data["cue"]) {
    const found = cues(draft, now).find((c) => c.id === data["cue"]);
    if (found) startPick(found);
  } else if (data["sure"] && activePick && isSure(data["sure"])) {
    activePick.sure = data["sure"];
    draw();
  } else if (data["edit"]) {
    openPickId = data["edit"];
    draw();
    byId("editor").scrollIntoView({ block: "center", behavior: "smooth" });
  } else if (data["act"] === "done") {
    openPickId = "";
    draw();
  } else if (data["act"] === "drop") {
    draft.picks = draft.picks.filter((x) => x.id !== openPickId);
    openPickId = "";
    draw();
  } else if (button.id === "see") {
    void see();
  } else if (button.id === "again") {
    replay();
  } else if (button.id === "make") {
    void makeVideo();
  } else if (button.id === "cancel") {
    job?.abort();
  } else if (button.id === "save") {
    downloadVideo();
  } else if (button.id === "share") {
    void shareVideo();
  } else if (button.id === "forget") {
    void forget();
  } else if (button.id === "more") {
    draft.page++;
    draw();
  } else if (button.id === "own") {
    startPick({ id: `own${Date.now()}`, caption: "" });
  } else if (button.id === "hard") {
    startPick({ id: "hard", caption: "malam yang berat", sure: "bulan", soft: true });
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
  if (target.id === "born") {
    draft.born = target.value;
    draft.page = 0;
    draw();
    return;
  }
  if (target.id === "city" && isCity(target.value)) {
    draft.city = target.value;
    draw();
    return;
  }
  const activePick = draft.picks.find((x) => x.id === openPickId);
  const field = target.dataset["f"];
  if (!activePick || !field || (!target.value && field === "date")) return;
  if (field === "date") {
    const nextDate =
      activePick.sure === "tanggal"
        ? target.value
        : activePick.sure === "bulan"
          ? `${target.value}-15`
          : `${target.value.padStart(4, "0")}-07-01`;
    if (isDate(nextDate)) {
      activePick.date = nextDate;
      draw();
    }
  } else if (field === "city" && isCity(target.value)) {
    activePick.city = target.value;
    draw();
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const activePick = draft.picks.find((x) => x.id === openPickId);
  const field = target.dataset["f"];
  if (activePick && (field === "caption" || field === "note")) {
    activePick[field] = target.value;
    saveDraft(draft);
    stale();
  }
  if (target.id === "title" || target.id === "message") {
    draft[target.id] = target.value;
    saveDraft(draft);
    stale();
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && !busy) studio?.stop();
});

addEventListener("pageshow", (event) => {
  if (event.persisted) {
    paying = false;
    syncShop();
  }
});

// Load shop state (fail closed when unavailable).
void fetch("/api/shop")
  .then(async (response) => {
    if (!response.ok) return;
    const reply = (await response.json()) as ShopReply;
    if (typeof reply.open !== "boolean" || typeof reply.test !== "boolean" || typeof reply.price !== "number") return;
    shop = reply;
    syncShop();
    if (!shop.open) {
      const saved = await loadSavedVideo("last");
      if (saved && !file) {
        file = saved;
        showSaved("Video terakhirmu masih ada di browser ini.");
      }
    }
  })
  .catch(() => {
    // Fail closed: keep checkout and make hidden.
  });

byId<HTMLInputElement>("title").value = draft.title;
byId<HTMLInputElement>("message").value = draft.message;
byId<HTMLSelectElement>("city").value = draft.city;
byId<HTMLInputElement>("born").value = draft.born;
byId<HTMLInputElement>("born").max = today;
draw();
