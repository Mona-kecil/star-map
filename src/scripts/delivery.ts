// The video page: wait for the payment, then play the clean sky and hand it over.
import { type VideoInput, videoPath, type VideoReply } from "../lib/api";
import type { VideoRequest } from "../lib/video";
import { createSky, fontsReady } from "../sky/sky";
import { track } from "./analytics";
import { byId } from "./dom";

type State = "wait" | "ready" | "unknown" | "refunded" | "error";

const code = new URLSearchParams(location.search).get("k");
const link = location.origin + videoPath(code ?? "");

const canvas = byId<HTMLCanvasElement>("sky");
const sky = createSky(canvas);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const saveVideo = byId<HTMLButtonElement>("save-video");
const savePicture = byId<HTMLButtonElement>("save-picture");
const replay = byId<HTMLButtonElement>("again");
const share = byId<HTMLButtonElement>("share");
const progress = byId("progress");

function show(state: State) {
  for (const section of document.querySelectorAll<HTMLElement>("[data-state]"))
    section.hidden = section.dataset["state"] !== state;
  byId("keep").hidden = !code || state === "unknown" || state === "refunded";
}

// --- Waiting for the payment ---

const QUICK_FOR = 120_000;
/** When the first "pending" came back, or 0 before that. */
let pendingSince = 0;
let failures = 0;
let asking = false;
let waiting = true;
let timer: ReturnType<typeof setTimeout> | undefined;

function askLater() {
  clearTimeout(timer);
  if (document.hidden) return;
  timer = setTimeout(ask, Date.now() - pendingSince < QUICK_FOR ? 3000 : 15_000);
}

function settle(state: Exclude<State, "wait">) {
  waiting = false;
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
    if (response.status === 404) return settle("unknown");
    if (!response.ok) throw new Error(String(response.status));
    const reply = (await response.json()) as VideoReply;
    failures = 0;
    if (reply.status === "paid") return void reveal(reply.video);
    if (reply.status === "refunded" || reply.status === "unknown") return settle(reply.status);
    if (reply.status !== "pending") throw new Error("Unexpected reply");
    pendingSince ||= Date.now();
    show("wait");
    askLater();
  } catch {
    // One dropped request while waiting is normal on a phone. Three in a row is worth saying.
    failures += 1;
    if (pendingSince && failures < 3) askLater();
    else settle("error");
  } finally {
    asking = false;
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearTimeout(timer);
    abortRecording();
  } else if (waiting) void ask();
});
byId("retry").addEventListener("click", () => {
  waiting = true;
  failures = 0;
  show("wait");
  void ask();
});

// --- The paid video ---

const inApp = /Instagram|TikTok|musical_ly|BytedanceWebview|FBAN|FBAV/i.test(navigator.userAgent);
const mp4 =
  "MediaRecorder" in window && "captureStream" in canvas
    ? ["video/mp4;codecs=avc1.640028", "video/mp4"].find((type) => MediaRecorder.isTypeSupported(type))
    : undefined;
let fileName = "sky-rewind";

function play() {
  if (calm) sky.still();
  else sky.play();
}

async function reveal(video: VideoRequest) {
  const slug = video.names
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (slug) fileName = `sky-rewind-${slug}`;
  settle("ready");
  await fontsReady();
  sky.set(video);
  play();
  lock(false);
}

function lock(locked: boolean) {
  saveVideo.disabled = savePicture.disabled = replay.disabled = locked;
}

function cannotSaveHere() {
  saveVideo.hidden = true;
  byId("open-browser").hidden = false;
}
// Downloads fail without a word inside app browsers, so neither button is worth offering there.
if (inApp || !mp4) cannotSaveHere();
if (inApp) savePicture.hidden = true;

function download(file: File) {
  const anchor = document.createElement("a");
  anchor.download = file.name;
  anchor.href = URL.createObjectURL(file);
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 60_000);
}

/** The finished video, kept until a fresh tap can share it. */
let finished: File | undefined;

function deliver(file: File) {
  const phone = matchMedia("(pointer: coarse)").matches && "canShare" in navigator;
  if (phone && navigator.canShare({ files: [file] })) {
    finished = file;
    share.hidden = false;
    progress.textContent = "Udah kerekam. Pencet tombol di bawah buat nyimpen atau ngirim.";
    return;
  }
  download(file);
  progress.textContent = "Videonya udah kesimpen.";
  track("video_saved", { kind: "video", way: "download" });
}

share.addEventListener("click", async () => {
  if (!finished) return;
  try {
    await navigator.share({ files: [finished] });
    track("video_saved", { kind: "video", way: "share" });
  } catch (error) {
    // Closing the share sheet is a choice. Anything else falls back to a download.
    if (error instanceof Error && error.name === "AbortError") return;
    download(finished);
    track("video_saved", { kind: "video", way: "download" });
  }
});

/** Stops the recording under way and throws it away. Does nothing otherwise. */
let abortRecording = () => {};

function record(type: string) {
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1e7 });
  const chunks: Blob[] = [];
  let ticker: ReturnType<typeof setInterval> | undefined;
  let aborted = false;
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.onstop = () => {
    clearInterval(ticker);
    abortRecording = () => {};
    for (const media of stream.getTracks()) media.stop();
    lock(false);
    if (aborted) progress.textContent = "Tadi tabnya ketutup, jadi rekamannya dibatalin. Coba lagi ya.";
    else if (!chunks.length) progress.textContent = "Rekamannya gagal. Coba lagi ya.";
    else deliver(new File(chunks, `${fileName}.mp4`, { type: "video/mp4" }));
  };
  const stop = () => {
    if (recorder.state !== "inactive") recorder.stop();
  };
  abortRecording = () => {
    aborted = true;
    sky.still();
    stop();
  };

  lock(true);
  share.hidden = true;
  const startedAt = Date.now();
  const total = Math.round(sky.duration);
  const report = () => {
    const seconds = Math.min(total, Math.floor((Date.now() - startedAt) / 1000));
    progress.textContent = `Lagi direkam, ${seconds} dari ${total} detik. Jangan pindah tab dulu.`;
  };
  report();
  ticker = setInterval(report, 1000);
  sky.still(0);
  recorder.start();
  // A short tail so the last frame makes it into the file.
  sky.play(() => setTimeout(stop, 200));
}

saveVideo.addEventListener("click", () => {
  if (!mp4) return;
  try {
    record(mp4);
  } catch {
    lock(false);
    progress.textContent = "";
    cannotSaveHere();
  }
});
savePicture.addEventListener("click", () => {
  sky.still();
  canvas.toBlob((blob) => {
    if (!blob) return;
    download(new File([blob], `${fileName}.png`, { type: "image/png" }));
    progress.textContent = "Gambarnya udah kesimpen.";
    track("video_saved", { kind: "picture", way: "download" });
  });
});
replay.addEventListener("click", play);

// --- Keeping the link ---

byId<HTMLAnchorElement>("wa-link").href = `https://wa.me/?text=${encodeURIComponent(link)}`;
const copy = byId<HTMLButtonElement>("copy-link");
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(link);
    copy.textContent = "Udah disalin";
    setTimeout(() => (copy.textContent = "Salin link"), 2000);
  } catch {
    // Some app browsers block the clipboard, so show the link for a long press.
    const field = byId<HTMLInputElement>("link-text");
    field.value = link;
    field.hidden = false;
    field.select();
  }
});

if (code) {
  show("wait");
  void ask();
} else settle("unknown");
