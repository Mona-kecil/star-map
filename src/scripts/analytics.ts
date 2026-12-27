// PostHog, loaded only after the page is up. Without a key every call does nothing.
import type { PostHog } from "posthog-js";
import type { AnalyticsEvents } from "../lib/api";

declare global {
  interface ImportMetaEnv {
    readonly PUBLIC_POSTHOG_KEY?: string;
    readonly PUBLIC_POSTHOG_HOST?: string;
  }
}

const KEY = import.meta.env.PUBLIC_POSTHOG_KEY;
const HOST = import.meta.env.PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com";

let client: PostHog | undefined;
const queue: ((posthog: PostHog) => void)[] = [];

/** The video link's `k` opens a paid video, so it and the hash never leave the browser. */
const scrubUrl = (value: string) => {
  if (!/^(https?:\/\/|\/)/.test(value)) return value;
  const url = new URL(value, location.origin);
  if (!url.searchParams.has("k") && !url.hash) return value;
  url.searchParams.delete("k");
  url.hash = "";
  return value.startsWith("/") ? url.pathname + url.search : url.href;
};
const scrub = <T>(value: T): T => {
  if (typeof value === "string") return scrubUrl(value) as T;
  if (Array.isArray(value)) return value.map(scrub) as T;
  if (value === null || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, scrub(inner)])) as T;
};

export function track<K extends keyof AnalyticsEvents>(event: K, properties: AnalyticsEvents[K]) {
  if (!KEY) return;
  const timestamp = new Date();
  const send = (posthog: PostHog) => posthog.capture(event, properties, { timestamp });
  if (client) send(client);
  else queue.push(send);
}

/** PostHog's anonymous id, "" until it has loaded or when there is no key. */
export const visitorId = () => client?.get_distinct_id() ?? "";

async function load(key: string) {
  const { default: posthog } = await import("posthog-js");
  posthog.init(key, {
    api_host: HOST,
    autocapture: false,
    disable_session_recording: true,
    person_profiles: "identified_only",
    capture_pageview: true,
    capture_pageleave: true,
    // Flag requests carry the first URL seen and skip before_send, and we use no flags or add-ons.
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    disable_surveys: true,
    before_send: (event) =>
      event && {
        ...event,
        properties: scrub(event.properties),
        ...(event.$set && { $set: scrub(event.$set) }),
        ...(event.$set_once && { $set_once: scrub(event.$set_once) }),
      },
  });
  client = posthog;
  for (const send of queue.splice(0)) send(posthog);
}

if (KEY) {
  const later = () => {
    // A blocked or failed download only costs us the numbers.
    const start = () => void load(KEY).catch(() => (queue.length = 0));
    if ("requestIdleCallback" in window) requestIdleCallback(start, { timeout: 4000 });
    else setTimeout(start, 1500);
  };
  if (document.readyState === "complete") later();
  else addEventListener("load", later, { once: true });
}
