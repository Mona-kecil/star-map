// A stand-in for DOKU with its own signature check, so our code is not graded by itself.
import http from "node:http";
import { createHash, createHmac, randomUUID } from "node:crypto";
export const ID = "BRN-0000-TEST",
  SECRET = "SK-test";
export const signature = (h, target, body) =>
  "HMACSHA256=" +
  createHmac("sha256", SECRET)
    .update(
      [
        `Client-Id:${h["client-id"]}`,
        `Request-Id:${h["request-id"]}`,
        `Request-Timestamp:${h["request-timestamp"]}`,
        `Request-Target:${target}`,
        ...(body ? ["Digest:" + createHash("sha256").update(body).digest("base64")] : []),
      ].join("\n"),
    )
    .digest("base64");
export const message = (invoice, amount, status = "SUCCESS") => ({
  order: { invoice_number: invoice, amount },
  transaction: { status },
  channel: { id: "QRIS_DOKU" },
  something_new: 1,
});
export const notify = (site, data, tamper = {}) => {
  const body = JSON.stringify(data),
    h = {
      "client-id": ID,
      "request-id": randomUUID(),
      "request-timestamp": new Date().toISOString().slice(0, 19) + "Z",
    };
  h.signature = signature(h, "/api/doku", body);
  return fetch(site + "/api/doku", { method: "POST", body, headers: { ...h, ...tamper } }).then((r) => r.status);
};
/** `calls` records every signed request the Worker made. */
export const start = () =>
  new Promise((ok) => {
    const orders = new Map();
    const calls = [];
    const s = http
      .createServer(async (q, r) => {
        let body = "";
        for await (const c of q) body += c;
        const send = (c, d) => r.writeHead(c, { "content-type": "application/json" }).end(JSON.stringify(d)),
          url = new URL(q.url, "http://x");
        if (url.pathname === "/pay") {
          orders.get(url.searchParams.get("i")).status = "SUCCESS";
          return send(200, {});
        } // buyer paid, but no notification is sent
        if (url.pathname === "/favicon.ico") return r.writeHead(204).end();
        if (url.pathname === "/page") return r.writeHead(200, { "content-type": "text/html" }).end("<h1>DOKU</h1>");
        if (q.headers["client-id"] !== ID || q.headers.signature !== signature(q.headers, url.pathname, body))
          return send(400, { error: { code: "invalid_signature" } });
        calls.push({ method: q.method, path: url.pathname, body: body ? JSON.parse(body) : null });
        if (q.method === "POST" && url.pathname === "/checkout/v1/payment") {
          const { order } = JSON.parse(body);
          if (!/^[A-Z0-9]{1,30}$/.test(order.invoice_number)) return send(400, { error: "invoice" });
          orders.set(order.invoice_number, { amount: order.amount, status: "PENDING" });
          return send(200, {
            message: ["SUCCESS"],
            response: {
              payment: {
                url: `http://127.0.0.1:${s.address().port}/page?i=${order.invoice_number}`,
              },
            },
          });
        }
        const o = orders.get(url.pathname.split("/").pop());
        return o ? send(200, message(url.pathname.split("/").pop(), String(o.amount), o.status)) : send(404, {});
      })
      .listen(0, "127.0.0.1", () =>
        ok({
          url: `http://127.0.0.1:${s.address().port}`,
          calls,
          close: () => {
            s.close();
            s.closeAllConnections();
          },
        }),
      );
  });
