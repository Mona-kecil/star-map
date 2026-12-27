// Talks to DOKU Checkout with its non-SNAP signatures.
// https://developers.doku.com/accept-payments/doku-checkout/integration-guide/backend-integration

export type Doku = { base: string; clientId: string; secret: string };

/** What DOKU says about one order, from a notification or a status lookup. */
export type Payment = { invoice: string; amount: number; status: string; channel: string | null };

type Signed = {
  clientId: string;
  requestId: string;
  timestamp: string;
  /** The path of the URL being called. */
  target: string;
  /** The exact bytes sent. GET requests have none, so they carry no digest. */
  body?: BufferSource | undefined;
};

const encoder = new TextEncoder();
const base64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));

export async function sign(secret: string, { clientId, requestId, timestamp, target, body }: Signed): Promise<string> {
  const lines = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${timestamp}`,
    `Request-Target:${target}`,
  ];
  if (body) lines.push(`Digest:${base64(await crypto.subtle.digest("SHA-256", body))}`);
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return `HMACSHA256=${base64(await crypto.subtle.sign("HMAC", key, encoder.encode(lines.join("\n"))))}`;
}

async function call(doku: Doku, method: "GET" | "POST", target: string, payload?: object) {
  const body = payload && encoder.encode(JSON.stringify(payload));
  const requestId = crypto.randomUUID();
  const timestamp = `${new Date().toISOString().slice(0, 19)}Z`;
  const signature = await sign(doku.secret, { clientId: doku.clientId, requestId, timestamp, target, body });
  const response = await fetch(doku.base.replace(/\/+$/, "") + target, {
    method,
    ...(body && { body }),
    signal: AbortSignal.timeout(12_000),
    headers: {
      "Client-Id": doku.clientId,
      "Request-Id": requestId,
      "Request-Timestamp": timestamp,
      Signature: signature,
      "Content-Type": "application/json",
    },
  });
  const data: unknown = await response.json().catch(() => null);
  return { status: response.status, data };
}

const fields = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

/** Whole rupiah. DOKU may send a number or a string such as "67000.00". */
function readAmount(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^\d{1,12}(\.0{1,2})?$/.test(text)) return null;
  return Number(text) || null;
}

export function readPayment(data: unknown): Payment | null {
  const { order, transaction, channel } = fields(data);
  const { invoice_number: invoice, amount: rawAmount } = fields(order);
  const { status } = fields(transaction);
  const { id } = fields(channel);
  const amount = readAmount(rawAmount);
  if (typeof invoice !== "string" || typeof status !== "string" || amount === null) return null;
  return { invoice, amount, status, channel: typeof id === "string" && /^\w{1,64}$/.test(id) ? id : null };
}

type Checkout = {
  invoice: string;
  amount: number;
  email: string;
  /** Where DOKU sends the buyer afterwards. */
  back: string;
  /** Where DOKU posts the result, instead of the URL set in its Back Office. The two paths must match. */
  notify: string;
};

/** Returns the address of DOKU's payment page. */
export async function checkout(doku: Doku, { invoice, amount, email, back, notify }: Checkout): Promise<string> {
  const { status, data } = await call(doku, "POST", "/checkout/v1/payment", {
    order: {
      amount,
      invoice_number: invoice,
      currency: "IDR",
      language: "ID",
      auto_redirect: true,
      callback_url: back,
      callback_url_result: back,
      line_items: [{ id: "1", name: "Video langit Sky Rewind", quantity: 1, price: amount }],
    },
    payment: { payment_due_date: 60 },
    customer: { email },
    additional_info: { override_notification_url: notify },
  });
  const { url } = fields(fields(fields(data)["response"])["payment"]);
  // The buyer's browser is sent here, so it must be as safe as the API we called.
  if (status === 200 && typeof url === "string" && URL.canParse(url))
    if (new URL(url).protocol === new URL(doku.base).protocol) return url;
  // Only the error code is kept: DOKU's messages can repeat what the buyer typed.
  const { code } = fields(fields(data)["error"]);
  throw new Error(`DOKU checkout failed with ${status} ${typeof code === "string" ? code : ""}`);
}

/** DOKU's current answer about one order, or null when it has none. */
export async function lookUp(doku: Doku, invoice: string): Promise<Payment | null> {
  const { status, data } = await call(doku, "GET", `/orders/v1/status/${invoice}`);
  const payment = status === 200 ? readPayment(data) : null;
  if (payment?.invoice === invoice) return payment;
  if (status !== 404) console.error(`DOKU status lookup for ${invoice} gave ${status} with no usable payment`);
  return null;
}

/** True only when the message was signed with our secret, over these exact bytes and this path. */
export async function isFromDoku(doku: Doku, request: Request, body: ArrayBuffer): Promise<boolean> {
  const header = (name: string) => request.headers.get(name) ?? "";
  const expected = encoder.encode(
    await sign(doku.secret, {
      clientId: doku.clientId,
      requestId: header("request-id"),
      timestamp: header("request-timestamp"),
      target: new URL(request.url).pathname,
      body,
    }),
  );
  const given = encoder.encode(header("signature"));
  return (
    header("client-id") === doku.clientId &&
    given.length === expected.length &&
    crypto.subtle.timingSafeEqual(given, expected)
  );
}
