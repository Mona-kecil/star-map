// The paid delivery page: poll payment status, load nights from localStorage, preview & export MP4 on-device.
import { type VideoInput, videoPath, type VideoReply } from "../lib/api";
import { draftToRequest, type StoryRequest } from "../lib/video";
import { track } from "./analytics";
import { byId } from "./dom";
import { loadDraft, loadSavedVideo, saveVideoBlob } from "./storage";

type State = "wait" | "ready" | "empty" | "unknown" | "refunded" | "error";

const code = new URLSearchParams(location.search).get("k")?.trim() ?? "";
const link = location.origin + videoPath(encodeURIComponent(code));

const canvas = byId<HTMLCanvasElement>("sky");
const againBtn = byId<HTMLButtonElement>("again");
const makeBtn = byId<HTMLButtonElement>("make");
const cancelBtn = byId<HTMLButtonElement>("cancel");
const saveBtn = byId<HTMLButtonElement>("save");
const shareBtn = byId<HTMLButtonElement>("share");
const savedRow = byId("saved");
const bar = byId<HTMLProgressElement>("bar");
const statusEl = byId("status");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const setStatus = (text: string) => {
  statusEl.textContent = text;
};

function show(state: State) {
  for (const section of document.querySelectorAll<HTMLElement>("[data-state]")) {
    section.hidden = section.dataset["state"] !== state;
  }
  byId("keep").hidden = !code || state === "unknown" || state === "refunded";
}

// --- Waiting for payment ---

const QUICK_FOR = 120_000;
let pendingSince = 0;
let failures = 0;
let asking = false;
let waiting = true;
let timer: ReturnType<typeof setTimeout> | undefined;

function askLater() {
  clearTimeout(timer);
  if (document.hidden) return;
  timer = setTimeout(() => void ask(), Date.now() - pendingSince < QUICK_FOR ? 3000 : 15_000);
}

function settle(state: Exclude<State, "wait">) {
  waiting = false;
  clearTimeout(timer);
  show(state);
}

async function ask() {
  clearTimeout(timer);
  if (asking || !code) return;
  asking = true;
  try {
    const body: VideoInput = { code };
    const response = await fetch("/api/video", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.status === 404) {
      settle("unknown");
      return;
    }
    if (!response.ok) throw new Error(String(response.status));
    const reply = (await response.json()) as VideoReply;
    failures = 0;
    if (reply.status === "paid") {
      await unlock();
      return;
    }
    if (reply.status === "refunded" || reply.status === "unknown") {
      settle(reply.status);
      return;
    }
    if (reply.status !== "pending") throw new Error("Unexpected reply");
    pendingSince ||= Date.now();
    show("wait");
    askLater();
  } catch {
    failures += 1;
    if (pendingSince && failures < 3) askLater();
    else settle("error");
  } finally {
    asking = false;
  }
}

// --- Paid studio & MP4 export ---

type Studio = Awaited<ReturnType<(typeof import("../sky/studio"))["open"]>>;
let studio: Studio | null = null;
let job: AbortController | null = null;
let busy = false;
let file: Blob | null = null;
let fileName = "sky-rewind.mp4";

const movie = () => new File([file!], fileName, { type: "video/mp4" });

function showSaved(words: string) {
  setStatus(words);
  savedRow.hidden = false;
  shareBtn.hidden = !navigator.canShare?.({ files: [movie()] });
}

function playPreview() {
  if (!studio || busy) return;
  studio.play(() => {
    if (!file) setStatus("Udah selesai. Pencet tombol di atas buat bikin file videonya.");
  });
}

async function openReadyStudio(request: StoryRequest) {
  const slug = request.names
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (slug) fileName = `sky-rewind-${slug}.mp4`;

  settle("ready");
  setStatus("Nyalain bintangnya dulu...");

  const [saved, opened] = await Promise.all([
    loadSavedVideo(code),
    import("../sky/studio")
      .then((mod) => mod.open(canvas, request))
      .catch((error: unknown) => {
        setStatus(error instanceof Error ? error.message : "Langitnya gagal dibuka. Coba muat ulang halaman ini.");
        return null;
      }),
  ]);

  if (saved && !file) {
    file = saved;
    showSaved("Video yang udah dibikin masih ada di browser ini. Simpan sekarang ya, kami nggak punya salinannya.");
  }

  if (!opened) return;
  studio = opened;
  againBtn.disabled = false;
  makeBtn.disabled = false;

  if (!file) setStatus("");
  if (calm) studio.still(0);
  else playPreview();
}

async function unlock() {
  const draft = loadDraft();
  const request = draftToRequest(draft);
  if (!request) {
    byId<HTMLAnchorElement>("rewrite").href = `/?k=${encodeURIComponent(code)}`;
    settle("empty");
    return;
  }
  await openReadyStudio(request);
}

async function makeVideo() {
  if (busy || !studio) return;
  busy = true;
  job = new AbortController();
  makeBtn.disabled = true;
  againBtn.disabled = true;
  bar.value = 0;
  bar.hidden = false;
  cancelBtn.hidden = false;
  setStatus("Videonya lagi dibikin di HP kamu. Jangan tutup halaman ini dulu.");
  try {
    file = await studio.save((p) => {
      bar.value = p;
    }, job.signal);
    if (file) {
      await saveVideoBlob(file, code);
      showSaved(`Jadi! ${(file.size / 1e6).toFixed(0)} MB. Simpan sekarang ya, kami nggak punya salinannya.`);
    } else {
      setStatus("Dibatalin.");
    }
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Videonya gagal dibikin. Coba lagi.");
  } finally {
    busy = false;
    makeBtn.disabled = false;
    againBtn.disabled = false;
    bar.hidden = true;
    cancelBtn.hidden = true;
  }
}

function downloadVideo() {
  if (!file) return;
  const anchor = document.createElement("a");
  anchor.download = fileName;
  anchor.href = URL.createObjectURL(file);
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 60_000);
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

againBtn.addEventListener("click", playPreview);
makeBtn.addEventListener("click", () => void makeVideo());
cancelBtn.addEventListener("click", () => job?.abort());
saveBtn.addEventListener("click", downloadVideo);
shareBtn.addEventListener("click", () => void shareVideo());

byId("retry").addEventListener("click", () => {
  waiting = true;
  failures = 0;
  show("wait");
  void ask();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearTimeout(timer);
    if (!busy) studio?.stop();
  } else if (waiting) {
    void ask();
  }
});

// --- Keeping the link ---

byId<HTMLAnchorElement>("wa-link").href = `https://wa.me/?text=${encodeURIComponent(link)}`;
const copyBtn = byId<HTMLButtonElement>("copy-link");
copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(link);
    copyBtn.textContent = "Udah disalin";
    setTimeout(() => {
      copyBtn.textContent = "Salin link";
    }, 2000);
  } catch {
    const field = byId<HTMLInputElement>("link-text");
    field.value = link;
    field.hidden = false;
    field.select();
  }
});

if (code) {
  show("wait");
  void ask();
} else {
  settle("unknown");
}
