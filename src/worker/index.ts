// The routes in src/lib/api.ts. Cloudflare serves dist itself, so only paths with no file get here.
import { SOURCE, videoPath, type OrderReply, type ShopReply, type VideoReply } from "../lib/api";
import { parseVideo, PRICE } from "../lib/video";
import { checkout, isFromDoku, lookUp, readPayment, type Doku } from "./doku";
import { claimCheck, createOrder, findOrder, isCode, settle } from "./orders";

/** DOKU settings are Worker secrets. When any of them is missing the shop is closed. */
export type Env = {
  DB: D1Database;
  ASSETS?: Fetcher;
  DOKU_BASE?: string;
  DOKU_CLIENT_ID?: string;
  DOKU_SECRET?: string;
  /** Where DOKU sends its messages, when Bot Fight Mode would block them on the site's own domain. */
  DOKU_NOTIFY_ORIGIN?: string;
  POSTHOG_KEY?: string;
  POSTHOG_HOST?: string;
};

type Handler = (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;

const BODY_LIMIT = 2048;

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
const orderReply = (reply: OrderReply, status: number) => json(reply, status);
const videoReply = (reply: VideoReply, status = 200) => json(reply, status);

const dokuFrom = ({ DOKU_BASE: base, DOKU_CLIENT_ID: clientId, DOKU_SECRET: secret }: Env): Doku | null =>
  base && clientId && secret ? { base, clientId, secret } : null;

/** The body as a JSON object, or null when it is too big or is not one. */
async function readInput(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.body) return null;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of request.body as ReadableStream<Uint8Array>) {
    size += chunk.byteLength;
    if (size > BODY_LIMIT) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  try {
    const input: unknown = JSON.parse(text + decoder.decode());
    return typeof input === "object" && input !== null ? (input as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const matching = (value: unknown, pattern: RegExp, fallback: string) =>
  typeof value === "string" && pattern.test(value) ? value : fallback;

const shop: Handler = (_request, env) =>
  json({
    open: dokuFrom(env) !== null,
    test: /sandbox|127\.0\.0\.1/.test(env.DOKU_BASE ?? ""),
    price: PRICE,
  } satisfies ShopReply);

const order: Handler = async (request, env) => {
  const doku = dokuFrom(env);
  if (!doku) return orderReply({ error: "closed" }, 503);
  const input = await readInput(request);
  const video = parseVideo(input?.["video"], { fresh: true });
  if (!input || !video) return orderReply({ error: "video" }, 400);
  const email = typeof input["email"] === "string" ? input["email"].trim().toLowerCase() : "";
  if (email.length > 120 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email))
    return orderReply({ error: "email" }, 400);

  const code = await createOrder(env.DB, {
    amount: PRICE,
    email,
    video,
    source: matching(input["source"], SOURCE, "direct"),
    visitor: matching(input["visitor"], /^[\w-]{0,64}$/, ""),
  });
  if (!code) return orderReply({ error: "busy" }, 429);
  const { origin } = new URL(request.url);
  try {
    const url = await checkout(doku, {
      invoice: code,
      amount: PRICE,
      email,
      back: origin + videoPath(code),
      notify: `${env.DOKU_NOTIFY_ORIGIN || origin}/api/doku`,
    });
    return orderReply({ code, url }, 200);
  } catch (error) {
    console.error(`${code}: ${String(error)}`);
    return orderReply({ error: "doku" }, 502);
  }
};

const video: Handler = async (request, env, ctx) => {
  const code = (await readInput(request))?.["code"];
  if (!isCode(code)) return videoReply({ status: "unknown" }, 404);
  let found = await findOrder(env.DB, code);
  if (!found) return videoReply({ status: "unknown" }, 404);
  // DOKU's notification can be late or lost, so a waiting buyer's poll also asks DOKU.
  const doku = dokuFrom(env);
  if (doku && (await claimCheck(env.DB, code))) {
    try {
      const payment = await lookUp(doku, code);
      if (payment) await settle(env, ctx, payment);
    } catch (error) {
      console.error(`${code}: ${String(error)}`);
    }
    found = (await findOrder(env.DB, code)) ?? found;
  }
  if (found.status !== "paid") return videoReply({ status: found.status });
  const stored = parseVideo(JSON.parse(found.video));
  if (!stored) throw new Error(`${code}: the stored video no longer parses`);
  return videoReply({ status: "paid", video: stored });
};

const notification: Handler = async (request, env, ctx) => {
  const doku = dokuFrom(env);
  const body = await request.arrayBuffer();
  if (!doku || !(await isFromDoku(doku, request, body))) return json({ error: "signature" }, 401);
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return json({ error: "json" }, 400);
  }
  const payment = readPayment(data);
  // A failure to save throws, so DOKU gets a 500 and sends the message again.
  if (payment) await settle(env, ctx, payment);
  else console.error("DOKU notification with no readable payment");
  return json({ ok: true });
};

const sameOrigin =
  (handle: Handler): Handler =>
  (request, env, ctx) =>
    request.headers.get("origin") === new URL(request.url).origin
      ? handle(request, env, ctx)
      : json({ error: "origin" }, 403);

const ROUTES = new Map<string, { method: "GET" | "POST"; handle: Handler }>([
  ["/api/shop", { method: "GET", handle: shop }],
  ["/api/order", { method: "POST", handle: sameOrigin(order) }],
  ["/api/video", { method: "POST", handle: sameOrigin(video) }],
  ["/api/doku", { method: "POST", handle: notification }],
]);

async function noSuchPage(request: Request, env: Env): Promise<Response> {
  const page = await env.ASSETS?.fetch(new URL("/404", request.url));
  return page?.ok
    ? new Response(page.body, { status: 404, headers: page.headers })
    : new Response("Gak ketemu", { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const route = ROUTES.get(pathname);
    if (!route) return pathname.startsWith("/api/") ? json({ error: "not_found" }, 404) : noSuchPage(request, env);
    if (request.method !== route.method) return json({ error: "method" }, 405, { allow: route.method });
    return route.handle(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
