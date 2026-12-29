// Everything heavy: the sky, the music and the file. Loaded only when someone asks to see their sky. Nothing is uploaded.
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  canEncodeAudio,
  canEncodeVideo,
  Mp4OutputFormat,
  Output,
} from "mediabunny";
import type { StoryRequest } from "../lib/video";
import { compose } from "./music";
import { createOpen, openReady } from "./open";

const FPS = 30;

export async function open(canvas: HTMLCanvasElement, request: StoryRequest) {
  await openReady();
  const sky = createOpen(canvas);
  if (!sky.set(request) || !sky.score) throw new Error("Tanggalnya ada yang belum pas.");
  const music = await compose(sky.score);
  let live: { ctx: AudioContext; raf: number } | null = null;
  const stop = () => {
    if (!live) return;
    cancelAnimationFrame(live.raf);
    void live.ctx.close().catch(() => {});
    live = null;
  };
  sky.frame(0);
  return {
    duration: sky.duration,
    music,
    stop,
    still: (t: number) => sky.frame(t),
    play(done: () => void) {
      stop();
      const ctx = new AudioContext();
      const src = ctx.createBufferSource();
      src.buffer = music;
      src.connect(ctx.destination);
      const zero = ctx.currentTime + 0.08;
      src.start(zero);
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      const wallStart = performance.now() + 80;
      const me = (live = { ctx, raf: 0 });
      const tick = () => {
        if (live !== me) return;
        const t =
          ctx.state === "running"
            ? Math.max(0, ctx.currentTime - zero)
            : Math.max(0, (performance.now() - wallStart) / 1000);
        if (t >= sky.duration) {
          stop();
          done();
          return;
        }
        sky.frame(t);
        me.raf = requestAnimationFrame(tick);
      };
      tick();
    },
    async save(progress: (p: number) => void, signal: AbortSignal, seconds = Infinity) {
      stop();
      const small = document.createElement("canvas");
      small.width = 720;
      small.height = 1280;
      const c = small.getContext("2d")!;
      c.imageSmoothingQuality = "high";
      const bitrate = 3_200_000;
      if (
        typeof VideoEncoder === "undefined" ||
        !(await canEncodeVideo("avc", { width: 720, height: 1280, bitrate }))
      ) {
        throw new Error("Browser ini belum bisa bikin videonya. Coba buka di Chrome atau Safari terbaru.");
      }
      if (!(await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: 48000, bitrate: 128_000 }))) {
        (await import("@mediabunny/aac-encoder")).registerAacEncoder();
      }
      const target = new BufferTarget();
      const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
      const video = new CanvasSource(small, { codec: "avc", bitrate, keyFrameInterval: 2 });
      const audio = new AudioBufferSource({ codec: "aac", bitrate: 128_000 });
      output.addVideoTrack(video, { frameRate: FPS });
      output.addAudioTrack(audio);
      await output.start();
      const lock = await navigator.wakeLock?.request("screen").catch(() => null);
      const total = Math.min(seconds, sky.duration);
      const n = Math.round(total * FPS);
      const sound = audio.add(music);
      sound.catch(() => {});
      try {
        let lastYield = performance.now();
        for (let i = 0; i < n; i++) {
          if (signal.aborted) {
            await output.cancel();
            return null;
          }
          sky.frame(i / FPS);
          c.drawImage(canvas, 0, 0, 720, 1280);
          await video.add(i / FPS, 1 / FPS);
          const now = performance.now();
          if (i === 0 || now - lastYield >= 50) {
            progress(i / n);
            lastYield = now;
            await new Promise((resolve) => setTimeout(resolve));
          }
        }
        video.close();
        await sound;
        audio.close();
        await output.finalize();
        progress(1);
        return new Blob([target.buffer!], { type: "video/mp4" });
      } finally {
        void lock?.release();
      }
    },
  };
}
