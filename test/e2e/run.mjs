// The buying and on-device rendering flow end to end: built pages, real Worker, fake DOKU and Chrome.
// Run `pnpm build` first, then `pnpm e2e`.
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify, stripVTControlCharacters } from "node:util";
import { chromium } from "playwright-core";
import * as doku from "../fake-doku.mjs";

process.chdir(fileURLToPath(new URL("../..", import.meta.url)));
const exec = promisify(execFile);
const started = Date.now();
const tmp = mkdtempSync(join(tmpdir(), "skyrewind-e2e-"));
const workers = [];
let fake, browser, userAgent, cleaning, interrupted;

const signalGroup = (child, signal) => {
  try {
    process.kill(-child.pid, signal);
  } catch {}
};
const stop = async ({ child }) => {
  if (child.exitCode === null && child.signalCode === null) {
    signalGroup(child, "SIGTERM");
    await Promise.race([once(child, "exit"), sleep(3000, undefined, { ref: false })]);
  }
  signalGroup(child, "SIGKILL");
};
const cleanup = () =>
  (cleaning ??= (async () => {
    await browser?.close().catch(() => {});
    await Promise.all(workers.map(stop));
    fake?.close();
    rmSync(tmp, { recursive: true, force: true });
  })());
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    interrupted = true;
    cleanup().then(() => process.exit(130));
  });
process.on("exit", () => {
  for (const { child } of workers) signalGroup(child, "SIGKILL");
  rmSync(tmp, { recursive: true, force: true });
});

let failures = 0;
const check = (name, passed, detail = "") => {
  if (interrupted) return;
  if (!passed) failures++;
  console.log(`${passed ? "PASS" : "FAIL"} ${name}${detail ? `  [${detail}]` : ""}`);
};
const brief = (error) =>
  stripVTControlCharacters(String(error?.message ?? error))
    .replace(/\s+/g, " ")
    .slice(0, 300);

const freePort = () =>
  new Promise((ok) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => ok(port));
    });
  });

/** Starts `wrangler dev` with its own throwaway database. `vars` are the only DOKU settings it sees. */
async function startWorker(name, vars) {
  const wrangler = "node_modules/.bin/wrangler";
  const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" };
  for (const key of ["DOKU_BASE", "DOKU_CLIENT_ID", "DOKU_SECRET", "CLOUDFLARE_INCLUDE_PROCESS_ENV"]) delete env[key];
  const state = join(tmp, name);
  await exec(wrangler, ["d1", "migrations", "apply", "star-map", "--local", "--persist-to", state], { env });
  const port = await freePort();
  const args = ["dev", "--local", "--persist-to", state, "--ip", "127.0.0.1", "--port", String(port)];
  args.push("--local-upstream", `127.0.0.1:${port}`, "--inspector-port", "0", "--show-interactive-dev-session=false");
  for (const [key, value] of Object.entries({ ...vars, POSTHOG_KEY: "" })) args.push("--var", `${key}:${value}`);
  if (cleaning) throw new Error("stopping");
  const child = spawn(wrangler, args, { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  const worker = { name, child, log: "", url: `http://127.0.0.1:${port}` };
  workers.push(worker);
  child.stdout.on("data", (data) => (worker.log += data));
  child.stderr.on("data", (data) => (worker.log += data));
  for (const deadline = Date.now() + 30_000; ; await sleep(150)) {
    if (
      await fetch(`${worker.url}/api/shop`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return worker;
    if (child.exitCode !== null || Date.now() > deadline)
      throw new Error(`wrangler dev (${name}) did not start:\n${worker.log.slice(-3000)}`);
  }
}

const problems = [];
const posthog = [];
const pages = new Map();
const contexts = new Map();

/** A fresh browser context whose errors and analytics requests are all collected. */
async function open(flow, options = {}, expected = () => false) {
  const context = await browser.newContext({ ...options, userAgent });
  await context.route(
    (url) => url.hostname.includes("posthog"),
    (route) => {
      const script = route.request().resourceType() === "script";
      return route.fulfill({
        contentType: script ? "text/javascript" : "application/json",
        body: script ? "" : "{}",
        headers: { "access-control-allow-origin": "*" },
      });
    },
  );
  context.on("request", (request) => {
    const { hostname } = new URL(request.url());
    if (hostname.includes("posthog")) posthog.push(`${flow}: ${hostname}`);
  });
  context.on("console", (m) => {
    if (m.type() === "error" && !expected(m)) problems.push(`${flow}: ${m.text()} ${m.location().url}`);
  });
  context.on("weberror", (e) => problems.push(`${flow}: ${brief(e.error())}`));
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  pages.set(flow, page);
  const owner = flow.split("-")[0];
  const list = contexts.get(owner) ?? [];
  list.push(context);
  contexts.set(owner, list);
  return { context, page };
}

async function flow(name, body) {
  const failureShot = `test/shots/${name}-failed.png`;
  rmSync(failureShot, { force: true });
  try {
    await body();
  } catch (error) {
    check(`${name}: flow finished`, false, brief(error));
    await pages
      .get(name)
      ?.screenshot({ path: failureShot })
      .catch(() => {});
  } finally {
    const owned = contexts.get(name) ?? [];
    contexts.delete(name);
    await Promise.all(owned.map((ctx) => ctx.close().catch(() => {})));
  }
}

/** Resolves once #sky shows more than a flat fill. */
const painted = (page) =>
  page.waitForFunction(
    () => {
      const source = document.querySelector("#sky");
      if (!(source instanceof HTMLCanvasElement) || !source.width || !source.height) return false;
      const copy = document.createElement("canvas");
      copy.width = 180;
      copy.height = 320;
      const context = copy.getContext("2d");
      context.drawImage(source, 0, 0, copy.width, copy.height);
      const { data } = context.getImageData(0, 0, copy.width, copy.height);
      const colors = new Set();
      for (let i = 0; i < data.length; i += 4 * 23)
        if (data[i + 3]) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
      return colors.size >= 12 ? colors.size : false;
    },
    null,
    { timeout: 30_000 },
  );

/** No sideways scroll, and no control pushed off screen inside a parent that clips it. */
async function fits(page, name) {
  const { width } = page.viewportSize();
  const found = await page.evaluate((width) => {
    const cut = [...document.querySelectorAll("input, select, button, canvas, a")].filter((el) => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && (box.left < -1 || box.right > width + 1);
    });
    return { scroll: document.documentElement.scrollWidth, cut: cut.map((el) => el.id || el.tagName) };
  }, width);
  const passed = found.scroll <= width && found.cut.length === 0;
  check(name, passed, passed ? "" : `content is ${found.scroll}px wide, off screen: ${found.cut.join(", ")}`);
}

async function probe(flowName, file, minSeconds = 15) {
  const name = `${flowName}: the saved file is a 720x1280 h264+aac MP4`;
  const args = [
    "-v",
    "error",
    "-of",
    "json",
    "-show_entries",
    "stream=codec_type,codec_name,width,height:format=format_name,duration",
    file,
  ];
  let output;
  try {
    output = (await exec("ffprobe", args)).stdout;
  } catch (error) {
    if (error.code === "ENOENT") return console.log(`SKIP ${name}  [ffprobe is not installed]`);
    return check(name, false, brief(error));
  }
  const { streams, format } = JSON.parse(output);
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  const duration = Number(format.duration);
  check(
    name,
    format.format_name.includes("mp4") &&
      video?.codec_name === "h264" &&
      video.width === 720 &&
      video.height === 1280 &&
      audio?.codec_name === "aac" &&
      duration >= minSeconds &&
      duration <= 90,
    `${format.format_name} ${video?.codec_name} ${video?.width}x${video?.height} + ${audio?.codec_name} ${duration.toFixed(1)}s`,
  );
}

async function desktop(site, hasGpu) {
  const { page } = await open("desktop", { viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const orderPayloads = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname === "/api/order" && req.postData()) orderPayloads.push(req.postData());
  });

  await page.goto(`${site}/`);
  await page.fill("#born", "1999-04-12");
  await page.selectOption("#city", "Yogyakarta");
  await page.locator("#rest").waitFor({ state: "visible" });
  await page.fill("#title", "Rani Rahasia");
  await page.fill("#message", "jauh dikit gak papa");

  await page.click("#see");
  await page.locator("#stage").waitFor({ state: "visible", timeout: 30_000 });
  await painted(page);
  check("desktop: preview opens on / with painted lake sky", true);
  check(
    "desktop: open shop shows checkout and hides private mode",
    (await page.locator("#checkout").isVisible()) && !(await page.locator("#private-mode").isVisible()),
  );

  await page.fill("#email", "e2e-desktop@example.com");
  await page.click("#buy");
  await page.waitForURL((url) => url.origin === fake.url);
  const code = new URL(page.url()).searchParams.get("i");
  check("desktop: #buy opens DOKU checkout for a new order", Boolean(code), code ?? "");

  const sent = orderPayloads.join("\n");
  check(
    "desktop: /api/order sends no names, dates, or message to the server",
    orderPayloads.length === 1 && !/Rani|Rahasia|jauh dikit|1999-04-12|Yogyakarta/i.test(sent),
    sent.slice(0, 120),
  );

  const paid = await fetch(`${fake.url}/pay?i=${code}`);
  if (!paid.ok) throw new Error(`fake DOKU /pay answered ${paid.status}`);
  await page.goto(`${site}/video?k=${code}`);
  await page.locator("#state-ready").waitFor({ state: "visible", timeout: 20_000 });
  check("desktop: paid order unlocks on /video via lost-notification lookup", true);
  await painted(page);
  await page.screenshot({ path: "test/shots/desktop-ready.png" });

  const file = "test/shots/paid-video.mp4";
  if (hasGpu) {
    await page.click("#make");
    await page.locator("#saved").waitFor({ state: "visible", timeout: 180_000 });
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), page.click("#save")]);
    await download.saveAs(file);
    const { size } = statSync(file);
    check("desktop: #save downloads the encoded MP4", size > 100_000, `${download.suggestedFilename()}, ${size} bytes`);
    await probe("desktop", file, 15);
  } else {
    // On GPU-less runners (SwiftShader), prove the #make UI starts and cancels cleanly, then encode a 2s clip via the built studio chunk for ffprobe.
    await page.click("#make");
    await page.waitForFunction(() => Number(document.querySelector("#bar")?.value) > 0, null, { timeout: 60_000 });
    await page.click("#cancel");
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Dibatalin.", null, {
      timeout: 30_000,
    });
    check("desktop: #make encodes and #cancel stops cleanly on software WebGL2", true);
    const studioChunk = readdirSync("dist/_astro").find((name) => /^studio\..+\.js$/.test(name));
    if (!studioChunk) throw new Error("built studio chunk not found in dist/_astro");
    const bytes = await page.evaluate(async (chunkPath) => {
      const { open } = await import(chunkPath);
      const canvas = document.querySelector("#sky");
      const studio = await open(canvas, {
        who: "kamu",
        born: "1999-04-12",
        names: "Rani Rahasia",
        message: "jauh dikit gak papa",
        nights: [
          {
            date: "1999-04-12",
            time: "20:00",
            city: "Yogyakarta",
            moment: "malam aku lahir",
            note: "Senin malam",
            glow: "auto",
          },
        ],
      });
      const blob = await studio.save(() => {}, new AbortController().signal, 2);
      if (!blob) throw new Error("studio.save returned null");
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, `/_astro/${studioChunk}`);
    writeFileSync(file, Buffer.from(bytes));
    const { size } = statSync(file);
    check("desktop: built studio encodes a valid MP4 clip on software WebGL2", size > 50_000, `${size} bytes`);
    await probe("desktop", file, 1.8);
  }
}

async function phone(site) {
  const device = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
  const { page } = await open("phone", device);
  await page.goto(`${site}/?untuk=ibu`);
  check(
    "phone: /?untuk=ibu pre-selects Buat Ibu",
    (await page.locator('[data-who="ibu"]').getAttribute("aria-pressed")) === "true",
  );
  await page.fill("#born", "1976-05-09");
  await page.selectOption("#city", "Semarang");
  await page.locator("#rest").waitFor({ state: "visible" });
  await page.locator(".yes[data-cue]").first().click();
  await page.fill('[data-f="note"]', "listriknya mati, semua di teras");
  await page.click('[data-act="done"]');
  await fits(page, "phone: /?untuk=ibu does not scroll sideways");
  await page.screenshot({ path: "test/shots/phone-landing.png", fullPage: true });

  await page.click("#see");
  await page.locator("#stage").waitFor({ state: "visible", timeout: 30_000 });
  await painted(page);
  await page.fill("#email", "e2e-phone@example.com");
  await page.locator("#buy").tap();
  await page.waitForURL((url) => url.origin === fake.url);
  const code = new URL(page.url()).searchParams.get("i");
  if (!code) throw new Error(`no order code in ${page.url()}`);

  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/video");
  answer.catch(() => {});
  await page.goto(`${site}/video?k=${code}`);
  const { status: state } = await (await answer).json();
  await sleep(200);
  check(
    "phone: unpaid order shows #state-wait",
    state === "pending" && (await page.locator("#state-wait").isVisible()),
    `status ${state}`,
  );
  await fits(page, "phone: /video does not scroll sideways while waiting");
  await page.screenshot({ path: "test/shots/phone-wait.png", fullPage: true });

  await page.evaluate(() => (window.e2eSamePage = true));
  const { price } = await fetch(`${site}/api/shop`).then((r) => r.json());
  const status = await doku.notify(site, doku.message(code, price));
  check("phone: Worker accepts DOKU signed notification", status === 200, `HTTP ${status}`);
  await page.locator("#state-ready").waitFor({ state: "visible", timeout: 20_000 });
  check("phone: #state-ready appears without a reload", await page.evaluate(() => window.e2eSamePage === true));
  await painted(page);
  await fits(page, "phone: /video does not scroll sideways when ready");
  await page.screenshot({ path: "test/shots/phone-ready.png", fullPage: true });

  // A different browser with empty localStorage gets a guided recovery link back to /?k=CODE.
  const { page: other } = await open("phone-empty", device);
  await other.goto(`${site}/video?k=${code}`);
  await other.locator("#state-empty").waitFor({ state: "visible", timeout: 20_000 });
  const href = await other.locator("#rewrite").getAttribute("href");
  check("phone: paid link in a fresh browser shows #state-empty recovery", href === `/?k=${code}`, href ?? "");
}

async function closed(site) {
  const { context, page } = await open("closed", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 });
  const outbound = [];
  const watch = (p) => {
    p.on("dialog", (d) => d.accept());
    p.on("request", (req) => {
      const u = new URL(req.url());
      outbound.push({
        origin: u.origin,
        method: req.method(),
        path: u.pathname + u.search,
        body: req.postData() ?? "",
      });
    });
  };
  watch(page);

  const shop = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/shop");
  shop.catch(() => {});
  await page.goto(`${site}/`);
  const reply = await (await shop).json();
  check("closed: /api/shop says the shop is closed", reply.open === false, JSON.stringify(reply));

  await page.fill("#born", "1996-11-04");
  await page.selectOption("#city", "Bandung");
  await page.click("#own");
  await page.fill('[data-f="caption"]', "malam wisuda");
  await page.click('[data-sure="tahun"]');
  await page.fill('[data-f="date"]', "2018");
  await page.click('[data-act="done"]');
  await page.fill("#title", "Rahasia Lokal");

  // Close the tab and reopen in the same browser context to verify localStorage persistence.
  await page.close();
  const reopened = await context.newPage();
  reopened.setDefaultTimeout(30_000);
  pages.set("closed", reopened);
  watch(reopened);
  await reopened.goto(`${site}/`);
  check(
    "closed: nights and title survive closing and reopening the tab",
    (await reopened.inputValue("#title")) === "Rahasia Lokal" &&
      (await reopened.locator("#line").innerText()).includes("malam wisuda"),
  );

  await reopened.click("#see");
  await reopened.locator("#stage").waitFor({ state: "visible", timeout: 30_000 });
  await painted(reopened);
  check(
    "closed: private mode enables #make and hides #checkout",
    (await reopened.locator("#private-mode").isVisible()) && !(await reopened.locator("#checkout").isVisible()),
  );
  await reopened.screenshot({ path: "test/shots/closed.png", fullPage: true });

  await reopened.click("#make");
  await reopened.locator("#cancel").waitFor({ state: "visible" });
  await sleep(600);
  await reopened.click("#cancel");
  await reopened.waitForFunction(() => document.querySelector("#status")?.textContent === "Dibatalin.", null, {
    timeout: 20_000,
  });
  check("closed: cancel stops on-device encoding cleanly", true);

  await reopened.click("#forget");
  await reopened.waitForLoadState();
  await sleep(400);
  const wiped = await reopened.evaluate(() => JSON.stringify(Object.values(localStorage)).includes("Rahasia Lokal"));
  check("closed: #forget wipes all saved nights from the browser", !wiped);

  const leaked = outbound.filter(
    (r) =>
      (r.origin !== site && !r.origin.startsWith("blob:") && !r.origin.startsWith("data:")) ||
      /Rahasia|1996-11-04|wisuda/i.test(r.path + r.body),
  );
  check("closed: zero personal data leaves the browser", leaked.length === 0, JSON.stringify(leaked).slice(0, 200));
}

async function privacy(site) {
  const { page } = await open(
    "privacy",
    {},
    (m) => m.location().url.endsWith("/api/video") && m.text().includes("404"),
  );
  await page.goto(`${site}/video?k=ZZZZZZZZZZZZ`);
  await page.locator("#state-unknown").waitFor({ state: "visible" });
  check("privacy: wrong code shows #state-unknown", !(await page.locator("#state-ready").isVisible()));
  await page.screenshot({ path: "test/shots/unknown.png" });

  const post = (path, body) =>
    fetch(site + path, {
      method: "POST",
      headers: { origin: site, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const made = await post("/api/order", { email: "e2e-privacy@example.com", source: "e2e", visitor: "" });
  const { code } = await made.json();
  if (!code) throw new Error(`/api/order answered ${made.status} without a code`);
  const reply = await post("/api/video", { code });
  const text = await reply.text();
  check(
    "privacy: /api/video returns only payment status and no personal data",
    reply.status === 200 && text === '{"status":"pending"}' && !/e2e-privacy/i.test(text),
    `HTTP ${reply.status} ${text}`,
  );
}

async function main() {
  if (!existsSync("dist/index.html")) throw new Error("dist is missing: run `pnpm build` first");
  mkdirSync("test/shots", { recursive: true });
  fake = await doku.start();
  const hasGpu = !process.env.E2E_NO_GPU && existsSync("/dev/dri/renderD128");
  const chromeArgs = [
    "--disable-blink-features=AutomationControlled",
    "--autoplay-policy=no-user-gesture-required",
    ...(hasGpu ? ["--use-angle=gl-egl", "--ignore-gpu-blocklist"] : []),
  ];
  const [shop, shut, chrome] = await Promise.all([
    startWorker("open", { DOKU_BASE: fake.url, DOKU_CLIENT_ID: doku.ID, DOKU_SECRET: doku.SECRET }),
    startWorker("closed", { DOKU_BASE: "", DOKU_CLIENT_ID: "", DOKU_SECRET: "" }),
    chromium.launch({
      channel: "chrome",
      args: chromeArgs,
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
    }),
  ]);
  browser = chrome;
  const version = await (await browser.newBrowserCDPSession()).send("Browser.getVersion");
  userAgent = version.userAgent.replace("HeadlessChrome", "Chrome");

  if (hasGpu) {
    await Promise.all([
      flow("phone", () => phone(shop.url)),
      flow("closed", () => closed(shut.url)),
      flow("privacy", () => privacy(shop.url)),
    ]);
    // Run the full MP4 encode after the lighter flows so GPU/CPU encoding is not starved by other WebGL2 tabs.
    await flow("desktop", () => desktop(shop.url, hasGpu));
  } else {
    // On GPU-less runners, run WebGL2 flows one at a time so SwiftShader tabs never starve each other's main thread.
    await flow("privacy", () => privacy(shop.url));
    await flow("phone", () => phone(shop.url));
    await flow("closed", () => closed(shut.url));
    await flow("desktop", () => desktop(shop.url, hasGpu));
  }

  check("no page errors or console errors in any flow", problems.length === 0, problems.join(" | ").slice(0, 900));
  if (process.env.PUBLIC_POSTHOG_KEY) console.log("SKIP no request to PostHog  [PUBLIC_POSTHOG_KEY is set]");
  else check("no request to PostHog without a key", posthog.length === 0, [...new Set(posthog)].join(", "));
  if (failures && !interrupted)
    for (const { name, log } of workers) console.log(`--- wrangler dev (${name}), last lines ---\n${log.slice(-2000)}`);
}

setTimeout(() => {
  console.log("FAIL the run took more than 420 seconds");
  cleanup().then(() => process.exit(1));
}, 420_000).unref();

try {
  await main();
} catch (error) {
  failures++;
  console.log(`FAIL the run could not finish  [${stripVTControlCharacters(String(error?.message ?? error))}]`);
}
await cleanup();
console.log(`${failures ? `${failures} failed` : "all passed"} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(failures ? 1 : 0);
