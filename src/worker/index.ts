import type { ShopReply } from "../lib/api";
import { PRICE } from "../lib/video";

/** DOKU settings are Worker secrets. When any of them is missing the shop is closed. */
export type Env = {
  DB: D1Database;
  DOKU_BASE?: string;
  DOKU_CLIENT_ID?: string;
  DOKU_SECRET?: string;
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/shop") {
      const reply: ShopReply = {
        open: Boolean(env.DOKU_BASE && env.DOKU_CLIENT_ID && env.DOKU_SECRET),
        test: /sandbox|127\.0\.0\.1/.test(env.DOKU_BASE ?? ""),
        price: PRICE,
      };
      return Response.json(reply, { headers: { "cache-control": "no-store" } });
    }
    return new Response("Gak ketemu", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
