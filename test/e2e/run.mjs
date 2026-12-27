// The buying flow end to end: the built pages, the real Worker, a fake DOKU and Chrome.
// Run `pnpm build` first, then `pnpm e2e`.
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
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

// Each Worker leads its own process group, so killing the group takes workerd with it.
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
  // Whatever breaks while we are tearing down after Ctrl-C is not a finding.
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
  // Without --local-upstream the Worker builds its URLs, such as DOKU's return link, on the production hostname.
  args.push("--local-upstream", `127.0.0.1:${port}`, "--inspector-port", "0", "--show-interactive-dev-session=false");
  // Test sales never reach analytics, whatever a local .dev.vars holds.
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

/** A fresh browser context whose errors and analytics requests are all collected. */
async function open(flow, options = {}, expected = () => false) {
  const context = await browser.newContext({ ...options, userAgent });
  // Test traffic never reaches analytics, even from a build that has a key.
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
  page.setDefaultTimeout(10_000);
  pages.set(flow, page);
  return page;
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
  }
}

const ONE_NIGHT = [["jadian", "2025-02-14", "Yogyakarta"]];

/** Makes the list of nights exactly `nights`, then writes the names and the message. */
async function fillSky(page, { names, message, nights = ONE_NIGHT }) {
  const row = (moment) => page.locator(`#rows [data-moment="${moment}"]`);
  const wanted = new Set(nights.map(([moment]) => moment));
  const shown = await page.locator("#rows [data-moment]").evaluateAll((all) => all.map((el) => el.dataset.moment));
  for (const moment of shown) if (!wanted.has(moment)) await row(moment).locator("[data-remove]").click();
  for (const [moment, date, city] of nights) {
    if (!shown.includes(moment)) await page.click(`[data-add="${moment}"]`);
    await row(moment).locator("[name=date]").fill(date);
    await row(moment).locator("[name=city]").selectOption(city);
  }
  await page.locator("[name=frame][value=macan]").check();
  await page.fill("#names", names);
  await page.fill("#message", message);
}

/** Resolves once #sky shows more than a flat fill. */
const painted = (page) =>
  page.waitForFunction(() => {
    const sky = document.querySelector("#sky");
    const source = sky instanceof HTMLCanvasElement ? sky : sky?.querySelector("canvas");
    if (!source?.width || !source.height) return false;
    const copy = document.createElement("canvas");
    copy.width = source.width;
    copy.height = source.height;
    const context = copy.getContext("2d");
    context.drawImage(source, 0, 0);
    const { data } = context.getImageData(0, 0, copy.width, copy.height);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 97)
      if (data[i + 3]) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    return colors.size >= 8 ? colors.size : false;
  });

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

/** How long the video for a request should be, from the same running order the page plays. */
async function seconds(video) {
  // esbuild ships inside wrangler.
  const fromWrangler = createRequire(createRequire(import.meta.url).resolve("wrangler/package.json"));
  const { build } = fromWrangler("esbuild");
  const bundle = await build({ entryPoints: ["src/sky/timeline.ts"], bundle: true, format: "esm", write: false });
  const code = Buffer.from(bundle.outputFiles[0].contents).toString("base64");
  const { timeline } = await import(`data:text/javascript;base64,${code}`);
  return timeline(video).duration;
}

/** Fills the form and presses #buy. Returns the order code DOKU's page was opened with. */
async function order(page, site, who, press) {
  await page.goto(`${site}/${who.query ?? ""}`);
  await fillSky(page, who);
  await page.fill("#email", who.email);
  await page.locator("#buy")[press]();
  await page.waitForURL((url) => url.origin === fake.url);
  const code = new URL(page.url()).searchParams.get("i");
  if (!code) throw new Error(`no order code in ${page.url()}`);
  return code;
}

async function probe(flow, file, length) {
  const name = `${flow}: the saved file is a 1080x1920 h264 MP4 of ${length} seconds`;
  const args = ["-v", "error", "-select_streams", "v:0", "-of", "json"];
  args.push("-show_entries", "stream=codec_name,width,height:format=format_name,duration", file);
  let output;
  try {
    output = (await exec("ffprobe", args)).stdout;
  } catch (error) {
    if (error.code === "ENOENT") return console.log(`SKIP ${name}  [ffprobe is not installed]`);
    return check(name, false, brief(error));
  }
  const { streams, format } = JSON.parse(output);
  const [video] = streams;
  const recorded = Number(format.duration);
  check(
    name,
    format.format_name.includes("mp4") &&
      video?.codec_name === "h264" &&
      video.width === 1080 &&
      video.height === 1920 &&
      // The recording stops a moment after the last frame.
      recorded >= length - 0.5 &&
      recorded <= length + 1.5,
    `${format.format_name.split(",").includes("mp4") ? "mp4" : format.format_name} ${video?.codec_name} ${video?.width}x${video?.height} ${recorded}s`,
  );
}

async function desktop(site) {
  const page = await open("desktop", { viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const who = { names: "Rani & Dimas", message: "jauh dikit gak papa", email: "e2e-desktop@example.com" };
  const code = await order(page, site, who, "click");
  check("desktop: #buy opens DOKU's payment page for a new order", true, code);
  const paid = await fetch(`${fake.url}/pay?i=${code}`);
  if (!paid.ok) throw new Error(`fake DOKU /pay answered ${paid.status}`);
  await page.goto(`${site}/video?k=${code}`);
  await page.locator("#state-ready").waitFor({ timeout: 20_000 });
  check("desktop: a paid order unlocks even when DOKU's notification is lost", true);
  await painted(page);
  await page.screenshot({ path: "test/shots/desktop-ready.png" });
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.click("#save-video")]);
  const file = join(tmp, "video.mp4");
  await download.saveAs(file);
  const { size } = statSync(file);
  check("desktop: #save-video downloads the video", size > 100_000, `${download.suggestedFilename()}, ${size} bytes`);
  const night = { moment: "jadian", date: "2025-02-14", time: "20:00", city: "Yogyakarta", glow: "auto" };
  await probe("desktop", file, await seconds({ nights: [night] }));
}

/** Buys a video of three nights and a reunion that is still to come. */
async function nights(site) {
  const page = await open("nights", { viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  await page.goto(`${site}/`);
  await page.fill("#names", "Nadia & Fajar");
  await page.fill("#email", "e2e-nights@example.com");
  await page.click("#buy");
  check(
    "nights: our example dates cannot be bought",
    (await page.locator("#out").textContent()).includes("masih contoh"),
  );
  const reunion = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const who = {
    names: "Nadia & Fajar",
    message: "tiga malam, satu langit",
    email: "e2e-nights@example.com",
    nights: [
      ["lahir_kamu", "2002-03-09", "Surabaya"],
      ["lahir_aku", "2003-07-21", "Medan"],
      ["jadian", "2025-02-14", "Yogyakarta"],
      ["ketemu_lagi", reunion, "Medan"],
    ],
  };
  const code = await order(page, site, who, "click");
  const video = {
    template: "pasangan",
    frame: "pink",
    names: who.names,
    message: who.message,
    nights: who.nights.map(([moment, date, city]) => ({ moment, date, time: "20:00", city, glow: "auto" })),
  };
  const paid = await fetch(`${fake.url}/pay?i=${code}`);
  if (!paid.ok) throw new Error(`fake DOKU /pay answered ${paid.status}`);
  await page.goto(`${site}/video?k=${code}`);
  await page.locator("#state-ready").waitFor({ timeout: 20_000 });
  await painted(page);
  const length = await seconds(video);
  const downloaded = page.waitForEvent("download", { timeout: 60_000 });
  downloaded.catch(() => {});
  await page.click("#save-video");
  const progress = await page.locator("#progress").textContent();
  check(
    "nights: the progress counts to the video's length",
    progress.includes(`dari ${Math.round(length)} detik`),
    progress,
  );
  // Kept beside the screenshots, to watch.
  const file = "test/shots/three-nights.mp4";
  await (await downloaded).saveAs(file);
  await probe("nights", file, length);
}

async function phone(site) {
  const device = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
  const page = await open("phone", device);
  await page.goto(`${site}/?untuk=ibu`);
  await painted(page);
  check("phone: the preview canvas is drawn", true);
  check(
    "phone: /?untuk=ibu opens the Ibu gift",
    await page.getByRole("heading", { name: "Photobox buat Ibu" }).isVisible(),
  );
  await fits(page, "phone: /?untuk=ibu does not scroll sideways");
  await page.screenshot({ path: "test/shots/phone-landing.png", fullPage: true });
  const who = {
    query: "?untuk=ibu",
    names: "Ibu & Ayu",
    message: "makasih ya Bu",
    email: "e2e-phone@example.com",
    nights: [
      ["lahir_ibu", "1975-08-21", "Solo"],
      ["jadi_ibu", "2004-11-27", "Jakarta"],
    ],
  };
  const code = await order(page, site, who, "tap");
  // The page starts on #state-wait, so only judge it once the Worker has answered.
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/video");
  answer.catch(() => {});
  await page.goto(`${site}/video?k=${code}`);
  const { status: state } = await (await answer).json();
  await sleep(200);
  const waiting = await page.locator("#state-wait").isVisible();
  check("phone: an unpaid order shows #state-wait", state === "pending" && waiting, `status ${state}`);
  await fits(page, "phone: /video does not scroll sideways while waiting");
  await page.screenshot({ path: "test/shots/phone-wait.png", fullPage: true });
  await page.evaluate(() => (window.e2eSamePage = true));
  const { price } = await fetch(`${site}/api/shop`).then((r) => r.json());
  const status = await doku.notify(site, doku.message(code, price));
  check("phone: the Worker accepts DOKU's signed notification", status === 200, `HTTP ${status}`);
  await page.locator("#state-ready").waitFor({ timeout: 20_000 });
  check("phone: #state-ready appears without a reload", await page.evaluate(() => window.e2eSamePage === true));
  await painted(page);
  await fits(page, "phone: /video does not scroll sideways when ready");
  await page.screenshot({ path: "test/shots/phone-ready.png", fullPage: true });
}

async function closed(site) {
  const page = await open("closed");
  const shop = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/shop");
  // Awaited below; this keeps an early failure from surfacing as an unhandled rejection.
  shop.catch(() => {});
  await page.goto(`${site}/`);
  const reply = await (await shop).json();
  check("closed: /api/shop says the shop is closed", reply.open === false, JSON.stringify(reply));
  await fillSky(page, { names: "Sari & Joko", message: "nanti dulu ya" });
  await page.click("#go");
  await painted(page);
  check("closed: the preview still works", true);
  await sleep(300);
  check("closed: #buy stays disabled", await page.locator("#buy").isDisabled());
  await page.screenshot({ path: "test/shots/closed.png", fullPage: true });
}

async function privacy(site) {
  // Chrome logs the contract's 404 for an unknown code as a console error.
  const page = await open("privacy", {}, (m) => m.location().url.endsWith("/api/video") && m.text().includes("404"));
  await page.goto(`${site}/video?k=ZZZZZZZZZZZZ`);
  await page.locator("#state-unknown").waitFor();
  check("privacy: a wrong code shows #state-unknown", !(await page.locator("#state-ready").isVisible()));
  await page.screenshot({ path: "test/shots/unknown.png" });

  const post = (path, body) =>
    fetch(site + path, {
      method: "POST",
      headers: { origin: site, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const video = {
    template: "pasangan",
    frame: "pink",
    names: "Sekar & Bagas",
    message: "rahasia cuma buat kamu",
    nights: [{ moment: "jadian", date: "2025-02-14", time: "20:00", city: "Yogyakarta", glow: "auto" }],
  };
  const made = await post("/api/order", { video, email: "e2e-privacy@example.com", source: "e2e", visitor: "" });
  const { code } = await made.json();
  if (!code) throw new Error(`/api/order answered ${made.status} without a code`);
  const reply = await post("/api/video", { code });
  const text = await reply.text();
  check(
    "privacy: a pending order's /api/video reply holds no names or message",
    reply.status === 200 && JSON.parse(text).status === "pending" && !/sekar|bagas|rahasia/i.test(text),
    `HTTP ${reply.status} ${text.slice(0, 120)}`,
  );
}

async function main() {
  if (!existsSync("dist/index.html")) throw new Error("dist is missing: run `pnpm build` first");
  mkdirSync("test/shots", { recursive: true });
  fake = await doku.start();
  const [shop, shut, chrome] = await Promise.all([
    startWorker("open", { DOKU_BASE: fake.url, DOKU_CLIENT_ID: doku.ID, DOKU_SECRET: doku.SECRET }),
    // Empty values override anything a local .dev.vars or .env might hold.
    startWorker("closed", { DOKU_BASE: "", DOKU_CLIENT_ID: "", DOKU_SECRET: "" }),
    chromium.launch({
      channel: "chrome",
      // posthog-js stays silent for anything that looks automated, which would make its check pass blindly.
      args: ["--disable-blink-features=AutomationControlled"],
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
    }),
  ]);
  browser = chrome;
  const version = await (await browser.newBrowserCDPSession()).send("Browser.getVersion");
  userAgent = version.userAgent.replace("HeadlessChrome", "Chrome");

  await Promise.all([
    flow("desktop", () => desktop(shop.url)),
    flow("nights", () => nights(shop.url)),
    flow("phone", () => phone(shop.url)),
    flow("closed", () => closed(shut.url)),
    flow("privacy", () => privacy(shop.url)),
  ]);

  check("no page errors or console errors in any flow", problems.length === 0, problems.join(" | ").slice(0, 900));
  if (process.env.PUBLIC_POSTHOG_KEY) console.log("SKIP no request to PostHog  [PUBLIC_POSTHOG_KEY is set]");
  else check("no request to PostHog without a key", posthog.length === 0, [...new Set(posthog)].join(", "));
  if (failures && !interrupted)
    for (const { name, log } of workers) console.log(`--- wrangler dev (${name}), last lines ---\n${log.slice(-2000)}`);
}

// Nothing here should take minutes. Fail instead of hanging CI.
setTimeout(() => {
  console.log("FAIL the run took more than 150 seconds");
  cleanup().then(() => process.exit(1));
}, 150_000).unref();

try {
  await main();
} catch (error) {
  failures++;
  console.log(`FAIL the run could not finish  [${stripVTControlCharacters(String(error?.message ?? error))}]`);
}
await cleanup();
console.log(`${failures ? `${failures} failed` : "all passed"} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(failures ? 1 : 0);
