# AgriNex interface and release notes

## Use the two versions

Open [AgriNex on GitHub Pages](https://kunal4060.github.io/agrinex/) or open `public/index.html` directly from the unpacked project to see the preview. Use a modern browser. Some phone file viewers cannot run JavaScript from a ZIP, so extract it first. Run `npm ci` and `npm start` in the project root to use the full Express version on [localhost](http://localhost:5000). No frontend build or CDN is required.

| Feature | Public preview | Express |
| --- | --- | --- |
| Browse and save | 11 listings from 2 example shops, filters, favourites, one-shop cart and printable estimates | Approved shops and their listings, current stock and server-priced orders |
| Mandi rates | Clearly labelled examples | Data.gov.in with a configured key, local records otherwise |
| Weather | Five-day Open-Meteo forecast, direct request | Open-Meteo via the existing server cache |
| Mitra | Local examples for three topics, no picture upload | Photo and text chat with configured provider, labelled example replies without a key |
| Accounts and support | Guest browsing and a copyable complaint draft | Sign-in, registration, role dashboards, complaint submission and configurable numbers |
| Payments and fulfilment | No orders or money movement | Existing COD, demo UPI, configured gateway and delivery tracking |

The static entry on the Pages branch uses `data-mode="preview"`. The Express entry uses `data-mode="server"`. Opening a local file or the GitHub Pages hostname also selects preview mode. Keep secrets, the database, local dependencies and runtime uploads outside the published frontend. The former installation guide and payment caveats remain in the README and the earlier research report. No live payment gateway has been vetted or enabled by this refresh.

## What changed

The initial screen no longer hides farm tools behind a language prompt. It starts with the saved choice or the supported browser language, falling back to English. A globe opens all three choices. The location picker defaults to Nashik and offers a few local towns. GPS is requested only on demand. The selected town is remembered. GPS coordinates remain in memory. Weather and distance calculations use the chosen location. The two sample shop distances are approximate straight-line distances.

The new mark combines a sunrise, a sprout and crop rows. Locally hosted DM Sans, Fraunces and Noto Sans Devanagari cover the three scripts and headline accent. Farm, storefront and package artwork is generated illustration. The generic packaging should never be used as a product label or evidence of a formulation. Check the official product label and shop before use.

The compact demo indicator opens a description of the limits. The preview cannot accept credentials or submit requests. It can print a bill estimate directly from a populated cart. For the full app the receipt follows the server response. The cart separates demo and server data. Removing the final unit offers a short undo. Motion is suppressed when the device requests reduced motion.

## Reference work

| Reference reviewed | Design decision |
| --- | --- |
| [Animate UI indicator](https://github.com/imskyleen/animate-ui/blob/43ac1f4d356eb0c2fd162a45d0b4e735a948a5fb/packages/react/src/internal/sliding-indicator.tsx) | Keep a single sliding highlight and remeasure on resize and font load so Hindi and Marathi labels fit. |
| [Uiverse button](https://github.com/uiverse-io/galaxy/blob/adbd2adde0a299a3956ea288fb444ec01891ca41/Buttons/0x-Sarthak_hungry-penguin-30.html) | Use a short press response, gentle release and fine-pointer hover. |
| [Motion press gesture](https://github.com/motiondivision/motion/blob/48cb2b27b8ab3d16e41752e0017fd3193d959251/packages/motion-dom/src/gestures/press/index.ts) | Stop destructive actions on early release, movement, cancellation or blur. Keep keyboard operation. |
| [Payment receipt animation](https://github.com/arslanagayev/payment-receipt-animation/tree/1c893a2c8452e2b3b59c8961abde0055f5928c12) | Feed a short paper bill through a clipped slot, pause between advances and finish with a perforated edge. |
| [Lucide](https://github.com/lucide-icons/lucide) | Use a self-hosted SVG subset instead of emoji. Icon and font notices are in `public/assets/licenses.txt`. |

The animation patterns are implemented in local JavaScript and CSS. The links mentioned only in reel comments were unavailable. The storefront avoids remote component runtimes, a background video, cursor-only controls and autoplay narration.

## Maintenance and checks

- `public/app.js` handles routing, navigation, location, preview data and transport.
- `public/market.js` handles the shop, cart, receipt, checkout and tracking.
- `public/services.js`, `account.js` and `dashboard.js` contain the farm tools, access and support forms, and authenticated workspaces.
- `public/i18n.js` contains the original shared dictionary. New contextual copy uses the local English, Hindi, Marathi helper.
- `public/sw.js` restricts caching to the public shell and its assets. Bump the cache name when changing the offline asset set.
- `node tests/ui.mjs` checks the UI scripts, dictionary parity, product rendering, sample replies, totals, preview restrictions and cached files. An optional static folder argument tests a Pages export.
- Run the API suite on a fresh disposable database as described in the README. The suite creates test records.
- For device checks, try the location picker, language switch, Saved filter, price sorting, cart undo, bill preview and crop suggestions. Check for clipping at 320, 360, 375, 390, 1024 and desktop widths.

No production keys, payment credentials or private customer records are included.

