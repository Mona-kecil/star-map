# Sky Rewind

Sky Rewind sells a personalised night-sky video as a digital gift in Indonesia. A buyer picks one to three past nights, and may add a night still to come. They watch a free watermarked preview, pay through DOKU, and the clean vertical video, 17 to 25 seconds long, unlocks in the browser. The site is at https://skyrewind.monosodiums.com.

Astro builds static pages into `dist`. A Cloudflare Worker in `src/worker` answers `/api` and keeps orders in D1. The contract between them is `src/lib/api.ts` and `src/lib/video.ts`. `src/sky/timeline.ts` holds the video's running order, which is also where its length comes from. The look is a Y2K photobox: `src/sky/booth.ts` draws the curtain, stickers and strip frames, `src/sky/photo.ts` the photo of one night, and `src/sky/sky.ts` puts them in motion.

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

Cloudflare Bot Fight Mode blocks DOKU's messages on `monosodiums.com`, so it is off for the whole domain since 28 December 2026. In case it is turned on again, the messages go to the Worker's own address, which is one more secret:

    pnpm wrangler secret put DOKU_NOTIFY_ORIGIN   # https://star-map.<account subdomain>.workers.dev

A Cloudflare rate limiting rule allows 10 requests to `/api/order` per 10 seconds from one address.

DOKU sends nothing until every payment method has a notification URL in its Back Office. If a message is lost, the video page asks DOKU itself, so an order still unlocks when the buyer comes back within 30 days.

## Analytics

Names, messages, emails and order codes never go to PostHog. Neither do exact dates. The events and the only properties they may carry are listed in `src/lib/api.ts`. The video link carries the order code, so the pages remove it from every address before sending.

The deploy passes the PostHog key and host to the Worker too, which reports each sale. Do not set `POSTHOG_KEY` or `POSTHOG_HOST` as Worker secrets.

## Credits

- Stars and constellation lines: d3-celestial, BSD-3-Clause (`src/data/LICENSE-d3-celestial`)
- Sky positions: Astronomy Engine, MIT
- Fonts: Bagel Fat One, Figtree and DotGothic16, SIL OFL 1.1 (`public/fonts`)
