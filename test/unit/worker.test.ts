// The real Worker on a real D1, inside miniflare. Only DOKU and PostHog are stand-ins.
import { readFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vite-plus/test";
import { ID, message, notify, SECRET, signature, start } from "../fake-doku.mjs";

// Both ship inside wrangler.
const fromWrangler = createRequire(createRequire(import.meta.url).resolve("wrangler/package.json"));
const { build } = fromWrangler("esbuild");
const { Miniflare, convertV4MiniflareOptions } = fromWrangler("miniflare");

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const night = { moment: "jadian", date: "2025-02-14", time: "20:00", city: "Yogyakarta", glow: "auto" };
const video = {
  template: "pasangan",
  frame: "pink",
  names: "Rani & Dimas",
  message: "jauh dikit gak papa",
  nights: [night],
};

type Event = { api_key: string; event: string; distinct_id: string; properties: Record<string, unknown> };
const events: Event[] = [];
let doku: Awaited<ReturnType<typeof serveDoku>>;
let posthog: Server;
let shop: Shop;
let script: string;
const running: { close: () => unknown }[] = [];

const serveDoku = () =>
  start() as Promise<{
    url: string;
    calls: { method: string; path: string; body: any }[];
    close: () => void;
  }>;

type Server = { url: string; close: () => void };
const serve = (listener: http.RequestListener) =>
  new Promise<Server>((resolve) => {
    const server = http.createServer(listener).listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      const close = () => {
        server.close();
        server.closeAllConnections();
      };
      running.push({ close });
      resolve({ url: `http://127.0.0.1:${port}`, close });
    });
  });

type Shop = { site: string; db: any };
async function boot(bindings: Record<string, string>, extra: object = {}): Promise<Shop> {
  const worker = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script,
      compatibilityDate: "2026-12-01",
      d1Databases: ["DB"],
      host: "127.0.0.1",
      port: 0,
      bindings,
      ...extra,
    }),
  );
  running.push({ close: () => worker.dispose() });
  const site = (await worker.ready).origin;
  const db = await worker.getD1Database("DB");
  const schema = readFileSync(path("../../migrations/0001_orders.sql"), "utf8").replace(/--.*$/gm, "");
  for (const statement of schema.split(";")) if (statement.trim()) await db.prepare(statement).run();
  return { site, db };
}
const settings = (base: string) => ({ DOKU_BASE: base, DOKU_CLIENT_ID: ID, DOKU_SECRET: SECRET });

beforeAll(async () => {
  const bundle = await build({
    entryPoints: [path("../../src/worker/index.ts")],
    bundle: true,
    format: "esm",
    write: false,
  });
  script = bundle.outputFiles[0].text;
  doku = await serveDoku();
  running.push(doku);
  posthog = await serve(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const event = JSON.parse(body) as Event;
    if (event.distinct_id === "posthog-is-down") return void request.socket.destroy();
    if (request.url === "/i/v0/e/") events.push(event);
    response.end("{}");
  });
  shop = await boot({ ...settings(doku.url), POSTHOG_KEY: "phc_test", POSTHOG_HOST: posthog.url });
}, 30_000);

afterAll(async () => {
  for (const one of running) await one.close();
});

let count = 0;
const fresh = (name: string) => `${name}-${++count}`;

async function post(site: string, route: string, data: unknown, origin: string | null = site) {
  const response = await fetch(site + route, {
    method: "POST",
    body: typeof data === "string" ? data : JSON.stringify(data),
    headers: origin === null ? {} : { origin },
  });
  expect(response.headers.get("cache-control")).toBe("no-store");
  return { http: response.status, ...((await response.json()) as Record<string, any>) } as Record<string, any>;
}
const order = (extra: Record<string, unknown> = {}, site = shop.site) =>
  post(site, "/api/order", { video, email: `${fresh("buyer")}@example.com`, source: "", visitor: "", ...extra });
async function placed(extra: Record<string, unknown> = {}) {
  const reply = await order(extra);
  expect(reply).toMatchObject({ http: 200 });
  return reply["code"] as string;
}
const look = (code: unknown, site = shop.site) => post(site, "/api/video", { code });
const row = (code: string) => shop.db.prepare("SELECT * FROM orders WHERE code = ?").bind(code).first();
const patch = (code: string, set: string) =>
  shop.db.prepare(`UPDATE orders SET ${set} WHERE code = ?`).bind(code).run();
const lookups = (code: string) => doku.calls.filter((call) => call.path === `/orders/v1/status/${code}`).length;
const tell = (code: string, amount: unknown = 67_000, status = "SUCCESS") =>
  notify(shop.site, message(code, amount as number, status)) as Promise<number>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** The sales PostHog heard about for one visitor, after giving stragglers time to arrive. */
async function sales(visitor: string) {
  const mine = () => events.filter((event) => event.distinct_id === visitor);
  for (let i = 0; i < 100 && !mine().length; i++) await sleep(20);
  await sleep(300);
  return mine();
}

/** A notification signed by hand, so that each part can be forged on its own. */
function deliver(body: string, { signed = body, target = "/api/doku", clientId = ID } = {}) {
  const headers: Record<string, string> = {
    "client-id": clientId,
    "request-id": crypto.randomUUID(),
    "request-timestamp": `${new Date().toISOString().slice(0, 19)}Z`,
  };
  headers["signature"] = signature(headers, target, signed);
  return fetch(`${shop.site}/api/doku`, { method: "POST", body, headers }).then((response) => response.status);
}

test.concurrent("a buyer orders, pays and only then gets the video", async () => {
  const visitor = fresh("visitor");
  const reply = await order({ email: "  Happy@Example.COM ", source: "tiktok/tante-1", visitor });
  expect(reply).toMatchObject({ http: 200, code: expect.stringMatching(/^SKY[A-HJ-NP-Z2-9]{12}$/) });
  const code = reply["code"] as string;
  expect(reply["url"]).toBe(`${doku.url}/page?i=${code}`);

  const sent = doku.calls.find((call) => call.body?.order?.invoice_number === code)!.body;
  expect(sent.order).toMatchObject({
    amount: 67_000,
    currency: "IDR",
    callback_url: `${shop.site}/video?k=${code}`,
    callback_url_result: `${shop.site}/video?k=${code}`,
  });
  expect(sent.customer).toEqual({ email: "happy@example.com" });
  expect(sent.additional_info).toEqual({ override_notification_url: `${shop.site}/api/doku` });
  expect(JSON.stringify(sent)).not.toContain(video.names);

  expect(await look(code)).toEqual({ http: 200, status: "pending" });
  expect(await tell(code)).toBe(200);
  expect(await look(code)).toEqual({ http: 200, status: "paid", video });
  expect(await row(code)).toMatchObject({ status: "paid", channel: "QRIS_DOKU", email: "happy@example.com" });
  expect(await sales(visitor)).toEqual([
    {
      api_key: "phc_test",
      event: "order_paid",
      distinct_id: visitor,
      properties: { price: 67_000, channel: "QRIS_DOKU", source: "tiktok/tante-1", $process_person_profile: false },
    },
  ]);
});

test.concurrent("the price comes from the server, whatever the page sends", async () => {
  const code = await placed({ price: 1, amount: 1, video: { ...video, price: 1 } });
  expect(await row(code)).toMatchObject({ amount: 67_000 });
  expect(doku.calls.find((call) => call.body?.order?.invoice_number === code)!.body.order.amount).toBe(67_000);
});

test.concurrent("a forged signature or a wrong client id changes nothing", async () => {
  const code = await placed();
  const body = JSON.stringify(message(code, 67_000));
  expect(await notify(shop.site, message(code, 67_000), { signature: "HMACSHA256=AAAA" })).toBe(401);
  expect(await notify(shop.site, message(code, 67_000), { signature: `HMACSHA256=${"A".repeat(43)}=` })).toBe(401);
  expect(await notify(shop.site, message(code, 67_000), { "client-id": "BRN-X" })).toBe(401);
  expect(await deliver(body, { clientId: "BRN-X" })).toBe(401);
  expect(await deliver(body, { target: "/api/elsewhere" })).toBe(401);
  // Signed, then altered on the way. Even added spaces count.
  expect(await deliver(body, { signed: JSON.stringify(message(code, 100)) })).toBe(401);
  expect(await deliver(`${body} `, { signed: body })).toBe(401);
  expect((await fetch(`${shop.site}/api/doku`, { method: "POST", body })).status).toBe(401);
  expect(await row(code)).toMatchObject({ status: "pending" });
  expect(await deliver(body)).toBe(200);
  expect(await row(code)).toMatchObject({ status: "paid" });
});

test.concurrent("only the exact amount opens the video", async () => {
  const visitor = fresh("visitor");
  const code = await placed({ visitor });
  for (const amount of [100, 66_999, 670_000, "67000.50", "67000abc", "0x105B8", " 67000", -67_000, null])
    expect(await tell(code, amount)).toBe(200);
  expect(await row(code)).toMatchObject({ status: "pending" });
  expect(await tell(code, "67000.00")).toBe(200);
  expect(await row(code)).toMatchObject({ status: "paid" });
  expect(await sales(visitor)).toHaveLength(1);
});

test.concurrent("a failed try is not final", async () => {
  const code = await placed();
  for (const status of ["FAILED", "PENDING", "EXPIRED", "success"]) expect(await tell(code, 67_000, status)).toBe(200);
  expect(await row(code)).toMatchObject({ status: "pending", paid_at: null });
  expect(await tell(code)).toBe(200);
  expect(await row(code)).toMatchObject({ status: "paid" });
});

test.concurrent("repeated notifications sell once", async () => {
  const visitor = fresh("visitor");
  const code = await placed({ visitor });
  expect(await Promise.all([tell(code), tell(code), tell(code)])).toEqual([200, 200, 200]);
  await patch(code, "paid_at = 1");
  expect(await tell(code)).toBe(200);
  expect(await row(code)).toMatchObject({ status: "paid", paid_at: 1 });
  expect(await sales(visitor)).toHaveLength(1);
});

test.concurrent("a refunded order stays refunded", async () => {
  const code = await placed();
  await patch(code, "status = 'refunded'");
  expect(await tell(code)).toBe(200);
  expect(await look(code)).toEqual({ http: 200, status: "refunded" });
  expect(lookups(code)).toBe(0);
});

test.concurrent("polling recovers a payment whose notification was lost", async () => {
  const code = await placed();
  await fetch(`${doku.url}/pay?i=${code}`);
  const before = events.length;
  expect(await look(code)).toEqual({ http: 200, status: "paid", video });
  expect(await row(code)).toMatchObject({ status: "paid", channel: "QRIS_DOKU" });
  // With no visitor id, the sale still counts, under a made-up one.
  for (let i = 0; i < 100 && events.length === before; i++) await sleep(20);
  expect(events.map((event) => event.distinct_id)).toContainEqual(
    expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  );
});

test.concurrent("simultaneous polls ask DOKU once, then not again for 10 seconds", async () => {
  const code = await placed();
  const poll = async () => expect(await look(code)).toEqual({ http: 200, status: "pending" });
  await Promise.all(Array.from({ length: 8 }, poll));
  expect(lookups(code)).toBe(1);
  await patch(code, "checked_at = checked_at - 8");
  await poll();
  expect(lookups(code)).toBe(1);
  await patch(code, "checked_at = checked_at - 3");
  await Promise.all(Array.from({ length: 8 }, poll));
  expect(lookups(code)).toBe(2);
});

test.concurrent("orders older than 30 days are not looked up", async () => {
  const code = await placed();
  await patch(code, "created_at = created_at - 30 * 86400 - 5");
  await fetch(`${doku.url}/pay?i=${code}`);
  expect(await look(code)).toEqual({ http: 200, status: "pending" });
  expect(lookups(code)).toBe(0);
});

test.concurrent("odd but genuine notifications are answered calmly", async () => {
  expect(await tell("SKYAAAAAAAAAAAA")).toBe(200);
  expect(await tell("PATCHYAAAAAAAAAAAA")).toBe(200);
  expect(await deliver("null")).toBe(200);
  expect(await deliver('{"order":{}}')).toBe(200);
  expect(await deliver("{not json")).toBe(400);
});

test.concurrent("unknown and malformed codes are unknown", async () => {
  for (const code of ["SKYAAAAAAAAAAAA", "skyaaaaaaaaaaaa", "' OR 1=1", "", 7, null, ["SKY"]])
    expect(await look(code)).toEqual({ http: 404, status: "unknown" });
  for (const body of ["", "null", "{", "[]", JSON.stringify({ code: "x".repeat(3000) })])
    expect(await post(shop.site, "/api/video", body)).toEqual({ http: 404, status: "unknown" });
});

test.concurrent("a bad email or video makes no order", async () => {
  const long = `${"a".repeat(109)}@example.com`;
  for (const email of ["", "bukan email", "a@b", "a b@example.com", "<x>@example.com", long, 5, undefined])
    expect(await order({ email })).toEqual({ http: 400, error: "email" });
  const lost = { ...video, nights: [{ ...night, city: "Atlantis" }] };
  for (const bad of [undefined, null, "video", lost, { ...video, names: "" }])
    expect(await order({ video: bad })).toEqual({ http: 400, error: "video" });
  for (const body of ["", "null", "{", "[]"])
    expect(await post(shop.site, "/api/order", body)).toEqual({ http: 400, error: "video" });
  expect(await order({ email: `${"a".repeat(108)}@example.com` })).toMatchObject({ http: 200 });
});

test.concurrent("a doubtful source or visitor is replaced, not trusted", async () => {
  const code = await placed({ source: "Not A Source!", visitor: "someone@example.com" });
  expect(await row(code)).toMatchObject({ source: "direct", visitor: "" });
  const long = await placed({ source: "a".repeat(49), visitor: "v".repeat(65) });
  expect(await row(long)).toMatchObject({ source: "direct", visitor: "" });
});

test.concurrent("a body over 2 KB is refused", async () => {
  const email = `${fresh("big")}@example.com`;
  expect(await order({ email, padding: "x".repeat(2048) })).toEqual({ http: 400, error: "video" });
  expect(await shop.db.prepare("SELECT code FROM orders WHERE email = ?").bind(email).first()).toBeNull();
});

test.concurrent("other sites can neither order nor read", async () => {
  const code = await placed();
  for (const origin of ["https://example.com", "null", null])
    for (const route of ["/api/order", "/api/video"])
      expect(await post(shop.site, route, { video, email: "x@example.com", code }, origin)).toEqual({
        http: 403,
        error: "origin",
      });
});

test.concurrent("one email holds at most 10 pending orders an hour", async () => {
  const email = `${fresh("eager")}@example.com`;
  const replies = await Promise.all(Array.from({ length: 14 }, () => order({ email })));
  expect(replies.filter((reply) => reply["http"] === 200)).toHaveLength(10);
  expect(replies.filter((reply) => reply["http"] === 429)).toEqual(Array(4).fill({ http: 429, error: "busy" }));
  expect(await order({ email: email.toUpperCase() })).toMatchObject({ http: 429 });
  await shop.db.prepare("UPDATE orders SET created_at = created_at - 3601 WHERE email = ?").bind(email).run();
  expect(await order({ email })).toMatchObject({ http: 200 });
});

test.concurrent("a PostHog outage does not touch the order", async () => {
  const code = await placed({ visitor: "posthog-is-down" });
  expect(await tell(code)).toBe(200);
  expect(await look(code)).toMatchObject({ http: 200, status: "paid" });
});

test.concurrent("routes, methods and missing pages", async () => {
  const reply = await fetch(`${shop.site}/api/shop`);
  expect(reply.headers.get("cache-control")).toBe("no-store");
  expect(await reply.json()).toEqual({ open: true, test: true, price: 67_000 });

  for (const [route, method, allow] of [
    ["/api/shop", "POST", "GET"],
    ["/api/order", "GET", "POST"],
    ["/api/video", "PUT", "POST"],
    ["/api/doku", "GET", "POST"],
  ] as const) {
    const refused = await fetch(shop.site + route, { method });
    expect([refused.status, refused.headers.get("allow"), refused.headers.get("cache-control")]).toEqual([
      405,
      allow,
      "no-store",
    ]);
  }
  for (const route of ["/api/nothing", "/api/shop/", "/api/__proto__"]) {
    const missing = await fetch(shop.site + route);
    expect([missing.status, missing.headers.get("cache-control")]).toEqual([404, "no-store"]);
  }
  const page = await fetch(`${shop.site}/nothing-here`);
  expect([page.status, await page.text()]).toEqual([404, "Gak ketemu"]);
});

test.concurrent("the built 404 page is served when assets are bound", async () => {
  const assets = await serve((request, response) => response.end(`asset ${request.url}`));
  const built = await boot(
    {},
    { serviceBindings: { ASSETS: { external: { address: new URL(assets.url).host, http: {} } } } },
  );
  const page = await fetch(`${built.site}/nothing-here`);
  expect([page.status, await page.text()]).toEqual([404, "asset /404"]);
});

test.concurrent("DOKU can be told to send its messages to another address", async () => {
  const elsewhere = await boot({ ...settings(doku.url), DOKU_NOTIFY_ORIGIN: "https://elsewhere.example" });
  const { code } = await order({}, elsewhere.site);
  const sent = doku.calls.find((call) => call.body?.order?.invoice_number === code)!.body;
  expect(sent.additional_info).toEqual({ override_notification_url: "https://elsewhere.example/api/doku" });
  expect(sent.order.callback_url).toBe(`${elsewhere.site}/video?k=${code}`);
});

test.concurrent("without DOKU's settings the shop is closed, but paid videos still open", async () => {
  const closed = await boot({ DOKU_BASE: doku.url, DOKU_CLIENT_ID: ID });
  const reply = await fetch(`${closed.site}/api/shop`);
  expect(await reply.json()).toMatchObject({ open: false });
  expect(await order({}, closed.site)).toEqual({ http: 503, error: "closed" });
  expect(await notify(closed.site, message("SKYAAAAAAAAAAAA", 67_000))).toBe(401);
  await closed.db
    .prepare("INSERT INTO orders VALUES ('SKYBBBBBBBBBBBB', 67000, 'a@b.co', ?, 'direct', '', 'paid', NULL, 1, 0, 2)")
    .bind(JSON.stringify(video))
    .run();
  expect(await look("SKYBBBBBBBBBBBB", closed.site)).toEqual({ http: 200, status: "paid", video });
});

test.concurrent("a DOKU that is down or talks nonsense gives 502", async () => {
  type Answer = [status: number, body: string];
  let answer: Answer = [200, "{}"];
  const broken = await serve((_request, response) => void response.writeHead(answer[0]).end(answer[1]));
  const through = await boot(settings(broken.url));
  const url = (value: unknown) => JSON.stringify({ response: { payment: { url: value } } });
  for (answer of [
    [500, url(`${broken.url}/page`)],
    [200, "<html>"],
    [200, "{}"],
    [200, url(5)],
    [200, url("javascript:alert(1)")],
    [200, url("/page")],
  ] satisfies Answer[])
    expect(await order({}, through.site)).toEqual({ http: 502, error: "doku" });
  broken.close();
  const email = `${fresh("unlucky")}@example.com`;
  expect(await order({ email }, through.site)).toEqual({ http: 502, error: "doku" });
  // Stored before DOKU was called, so nothing paid can ever be unknown to us.
  expect(await through.db.prepare("SELECT status FROM orders WHERE email = ?").bind(email).first()).toEqual({
    status: "pending",
  });
});

test.concurrent("a reunion that has passed is refused in a new order but still opens in a paid one", async () => {
  const passed = { ...video, nights: [night, { ...night, moment: "ketemu_lagi", date: "2026-01-02" }] };
  expect(await order({ video: passed })).toEqual({ http: 400, error: "video" });
  const code = await placed();
  await patch(code, `status = 'paid', video = '${JSON.stringify(passed)}'`);
  expect(await look(code)).toEqual({ http: 200, status: "paid", video: passed });
});

test.concurrent("the largest honest order fits in the body limit", async () => {
  const wide = (length: number) => "\u{1F319}".repeat(length);
  const past = ["lahir_kamu", "lahir_aku", "jadian"].map((moment) => ({ ...night, moment, city: "Bandar Lampung" }));
  const soon = { ...night, moment: "ketemu_lagi", date: `${new Date().getUTCFullYear() + 1}-06-12` };
  const big = { ...video, names: wide(16), message: wide(30), nights: [...past, soon] };
  expect(await order({ video: big, email: `${"a".repeat(108)}@example.com` })).toMatchObject({ http: 200 });
});
