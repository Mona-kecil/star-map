# Sky Rewind

Sky Rewind makes a personalised open night-sky video with music as a digital gift in Indonesia. A buyer picks a birth night and any extra nights that matter to them, watches a live preview of the real sky reflected over a quiet lake, pays through DOKU, and exports the clean vertical video directly in their browser. The site is at https://skyrewind.monosodiums.com.

Astro builds static pages into `dist`. Everything personal—birth date, chosen nights, names, messages, and the rendered video—stays inside the buyer's browser (`localStorage` and `IndexedDB`) and never touches the server. A Cloudflare Worker in `src/worker` handles `/api` and keeps zero-PII order state in D1 (`code`, `amount`, an HMAC-SHA256 `rate_key`, payment `status`, `channel`, ad `source`, and anonymous PostHog `visitor` id). The buyer's email is forwarded straight to DOKU for checkout and receipt and is never stored in D1. The contract between the pages and Worker is `src/lib/api.ts` and `src/lib/video.ts`.

## Run

You need Node 24 and pnpm.

    pnpm install
    pnpm dev          # pages only, without the API
    pnpm dev:doku     # pages and Worker against DOKU's sandbox, with keys from Deadbolt

To run the Worker without DOKU, with selling closed:

    pnpm build
    pnpm wrangler d1 migrations apply star-map --local
    pnpm wrangler dev

## Test

    pnpm check        # format, lint and types
    pnpm test         # unit tests
    pnpm build
    pnpm e2e          # the buying flow in Chrome

`pnpm e2e` needs `dist` and Google Chrome. It runs the real Worker against a fake DOKU with a throwaway database, so it needs no keys. It checks the saved video with `ffprobe` when that is installed. Screenshots go to `test/shots/`.

## Deploy

Every push to `main` deploys, after the checks pass. The workflow is `.github/workflows/ci.yml`. It builds, applies the D1 migrations, deploys the Worker and then tests the live site.

GitHub needs these:

- Secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, in the `production` environment, which only `main` can use.
- Repository variables `PUBLIC_POSTHOG_KEY` and `PUBLIC_POSTHOG_HOST`. Without a key there is no analytics. The host defaults to `https://eu.i.posthog.com`.

The API token needs Workers Scripts edit and D1 edit on the account, and Workers Routes edit on the `monosodiums.com` zone.

## DOKU

Selling is closed until all three of these Worker secrets exist:

    pnpm wrangler secret put DOKU_BASE         # https://api.doku.com
    pnpm wrangler secret put DOKU_CLIENT_ID
    pnpm wrangler secret put DOKU_SECRET

Never put sandbox keys on the live site. A sandbox payment costs nothing, so anyone could unlock a video for free.

The Worker sends DOKU the address `/api/doku` for payment notifications with each order. Set the same path as the notification URL in DOKU's Back Office.

`workers_dev` is `false` in `wrangler.jsonc` while Cloudflare Access guards the custom domain. Cloudflare Bot Fight Mode blocks DOKU's messages on `monosodiums.com`, so it is off for the whole domain since 28 December 2026. If Bot Fight Mode is ever turned on again, re-enable `workers_dev` and set one more secret so notifications route there:

    pnpm wrangler secret put DOKU_NOTIFY_ORIGIN   # https://star-map.<account subdomain>.workers.dev

A Cloudflare rate limiting rule allows 10 requests to `/api/order` per 10 seconds from one address, and the Worker caps each email at 10 pending orders per hour via the HMAC-SHA256 `rate_key`.

DOKU sends nothing until every payment method has a notification URL in its Back Office. If a message is lost, the video page asks DOKU itself, so an order still unlocks when the buyer comes back within 30 days.

## Analytics

Names, messages, emails, order codes and exact dates never go to PostHog. The events and the only properties they may carry are listed in `src/lib/api.ts`. The video link carries the order code, so the pages remove it from every address before sending.

The deploy passes the PostHog key and host to the Worker too, which reports each sale. Do not set `POSTHOG_KEY` or `POSTHOG_HOST` as Worker secrets.

## Credits

- Stars and constellation lines: d3-celestial, BSD-3-Clause (`src/data/LICENSE-d3-celestial`)
- Sky positions: Astronomy Engine, MIT
- Milky Way and Moon maps: NASA Scientific Visualization Studio (`src/assets/nasa`)
- In-browser video and audio encoding: Mediabunny, MPL-2.0
- Fonts: Young Serif and Instrument Sans, SIL OFL 1.1 (`public/fonts`)
