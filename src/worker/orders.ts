// An order is pending, paid or refunded. Only a pending order can become paid.
import type { AnalyticsEvents } from "../lib/api";
import type { Payment } from "./doku";
import type { Env } from "./index";

export type OrderStatus = "pending" | "paid" | "refunded";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 letters, none that look alike
const PENDING_PER_HOUR = 10;
const SECONDS_BETWEEN_CHECKS = 10;
const CHECK_FOR_SECONDS = 30 * 86_400;
const encoder = new TextEncoder();

const now = () => Math.floor(Date.now() / 1000);
/** Also DOKU's invoice number, so it stays within A-Z and 0-9, 30 at most. */
const newCode = () =>
  "SKY" + Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => LETTERS.charAt(byte & 31)).join("");
export const isCode = (value: unknown): value is string =>
  typeof value === "string" && /^SKY[A-HJ-NP-Z2-9]{12}$/.test(value);

/** Opaque per-email rate-limit key: first 16 bytes of HMAC-SHA256(secret, "rate:" + email) as lowercase hex. */
export async function rateKey(secret: string, email: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`rate:${email}`)));
  return Array.from(mac.subarray(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type NewOrder = { amount: number; rateKey: string; source: string; visitor: string };

/** Stores a pending order and returns its code, or null when this email already has too many. */
export async function createOrder(db: D1Database, order: NewOrder): Promise<string | null> {
  const code = newCode();
  const at = now();
  // One statement, so that simultaneous requests cannot all slip under the limit.
  const { meta } = await db
    .prepare(
      `INSERT INTO orders (code, amount, rate_key, source, visitor, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE (SELECT count(*) FROM orders WHERE rate_key = ?3 AND status = 'pending' AND created_at > ?6 - 3600) < ?7`,
    )
    .bind(code, order.amount, order.rateKey, order.source, order.visitor, at, PENDING_PER_HOUR)
    .run();
  return meta.changes ? code : null;
}

export const findOrder = (db: D1Database, code: string) =>
  db.prepare("SELECT status FROM orders WHERE code = ?").bind(code).first<{ status: OrderStatus }>();

/** True for one caller at a time: that caller may ask DOKU about this order now. */
export async function claimCheck(db: D1Database, code: string): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `UPDATE orders SET checked_at = ?2
       WHERE code = ?1 AND status = 'pending' AND checked_at < ?2 - ?3 AND created_at > ?2 - ?4`,
    )
    .bind(code, now(), SECONDS_BETWEEN_CHECKS, CHECK_FOR_SECONDS)
    .run();
  return meta.changes > 0;
}

/** Safe to repeat: only a pending order, paid in full, changes, and only once. */
export async function settle(env: Env, ctx: ExecutionContext, payment: Payment): Promise<void> {
  const { invoice, amount, status, channel } = payment;
  // FAILED is not final: DOKU Checkout lets the buyer try another way to pay.
  if (status !== "SUCCESS") return;
  const paid = await env.DB.prepare(
    `UPDATE orders SET status = 'paid', paid_at = ?3, channel = ?4
     WHERE code = ?1 AND amount = ?2 AND status = 'pending'
     RETURNING source, visitor`,
  )
    .bind(invoice, amount, now(), channel)
    .first<{ source: string; visitor: string }>();
  if (paid) return ctx.waitUntil(reportPaid(env, paid.visitor, { price: amount, channel, source: paid.source }));
  const order = await env.DB.prepare("SELECT amount FROM orders WHERE code = ?")
    .bind(invoice)
    .first<{ amount: number }>();
  if (order && order.amount !== amount) console.error(`amount mismatch on ${invoice}: DOKU says ${amount}`);
}

/** Tells PostHog about a sale. It never throws, so analytics cannot disturb an order. */
async function reportPaid(env: Env, visitor: string, properties: AnalyticsEvents["order_paid"]): Promise<void> {
  if (!env.POSTHOG_KEY) return;
  try {
    const response = await fetch(`${env.POSTHOG_HOST ?? "https://eu.i.posthog.com"}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        api_key: env.POSTHOG_KEY,
        event: "order_paid",
        distinct_id: visitor || crypto.randomUUID(),
        properties: { ...properties, $process_person_profile: false },
      }),
    });
    if (!response.ok) console.error(`PostHog answered ${response.status}`);
  } catch (error) {
    console.error(`PostHog unreachable: ${String(error)}`);
  }
}
