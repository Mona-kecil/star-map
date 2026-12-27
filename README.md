# Star Map

The code behind Sky Rewind: a page that rewinds tonight's sky to a date that matters and turns it into a 14-second vertical video.

## Build and test

    python3 build.py
    node --test test/*.cjs

- `dist/index.html` is the landing page. Deploy only this folder. Add `#2026` to the address for the year-end version.
- `private/studio.html` turns a pasted WhatsApp order into a clean MP4 and PNG. **Never deploy it.** Open it in Chrome.

## Before launch

- Set the seller's number in `WA` in `src/landing.html` (format `628xxxx`). Until then the order button only shows the message.
- The clean-video code also ships inside the public page, so the "contoh" watermark is a nudge, not protection.

## Credits

- Stars and constellation lines: d3-celestial, BSD-3-Clause (`data/LICENSE-d3-celestial`)
- Sky positions: Astronomy Engine, MIT (notice in `data/astronomy.js`)
- Fonts: Young Serif and Instrument Sans, SIL OFL 1.1 (`data/OFL-*.txt`)
