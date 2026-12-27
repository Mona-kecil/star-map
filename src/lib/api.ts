// The contract between the pages and the Worker. Every route answers JSON with cache-control: no-store.
import type { VideoRequest } from "./video";

/** GET /api/shop. `open` is false until DOKU's settings exist. `test` is true on DOKU's sandbox. */
export type ShopReply = { open: boolean; test: boolean; price: number };

/** POST /api/order, same origin only. */
export type OrderInput = { video: VideoRequest; email: string; source: string };
/** 200 with DOKU's payment page in `url`, else an error: video/email 400, busy 429, doku 502, closed 503. */
export type OrderReply =
  | { code: string; url: string }
  | { error: "video" | "email" | "busy" | "doku" | "closed" };

/** POST /api/video, same origin only. */
export type VideoInput = { code: string };
/** 200, or 404 for unknown. The request itself comes back only once it is paid. */
export type VideoReply =
  | { status: "paid"; video: VideoRequest }
  | { status: "pending" | "refunded" | "unknown" };

/** DOKU sends buyers back to /video?k=CODE, and that link keeps working. */
export const videoPath = (code: string) => `/video?k=${code}`;
