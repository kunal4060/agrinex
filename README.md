# AgriNex · Farmer marketplace

[Open the live preview](https://kunal4060.github.io/agrinex/) · [Design notes and reference links](REDESIGN.md)

For the offline demo, extract the project and open `public/index.html`. For an independent static host, set the entry page's `data-mode` to `preview` and publish only `public/`. For the full app, keep `data-mode="server"` and follow the setup below.

Farmers order seeds/fertilizer/pesticides from nearby approved shops, pay by
**COD** or **UPI via FamApp Gateway**, delivery with OTP, labour hiring,
mandi prices, weather + spray advice, govt schemes, and an AI farmer bot
(photo disease/pest/nutrient-deficiency help). **Marathi / Hindi / English**,
mobile-first, big buttons, works for first-time smartphone users.

Built fresh from scratch after auditing the Dec-20 Part-3 zip (see
`RESEARCH_REPORT.md`). Reused from the zip: 507-product master catalogue
(`data/farm-products.json`), product images, green branding, feature set.
Everything else is new code.

## Live demo preview

**https://kunal4060.github.io/agrinex/** — GitHub Pages static preview.
Design, shops, products, mandi (sample), schemes, labour and live weather
(Open-Meteo) work there with clearly-labelled demo data. Login, orders,
payment and the real AI bot need the backend below — the preview says so
instead of faking them.

## Run the full app

```bash
npm ci
npm start          # http://localhost:5000
```

Node ≥ 18. No build step. First run on an empty DB seeds demo data
(development only; production needs `SEED_DEMO=1` explicitly).

## Demo accounts (password for all: `agrinex123`)

| Role | Email |
|---|---|
| Admin | admin@agrinex.demo |
| Farmer | farmer@agrinex.demo |
| Shopkeeper | shop@agrinex.demo (Suresh Agro Center, approved) |
| Shopkeeper 2 | shop2@agrinex.demo (Vijay Krishi, Niphad) |
| Delivery | delivery@agrinex.demo |
| Labour | labour@agrinex.demo |

Demo data is clearly labelled in the UI (sample mandi prices, demo payment).
**Delete demo accounts / set `NODE_ENV=production` before any real launch.**

## Payment modes

1. **COD** — always available, pre-selected. Farmer pays on delivery.
2. **Demo UPI** — labelled demo; replicates the FamApp flow (session ID
   `FAM_XXXXXXXX`, unique-paise amount, 5-min expiry) so the full flow can be
   tested without real money. Disabled in production unless
   `ALLOW_DEMO_PAYMENT=1`.
3. **FamApp Gateway UPI** — real payments via the self-hosted
   [famapp-gateway](https://github.com/UmangSattawan/famapp-gateway) repo.
   Set `FAMAPP_GATEWAY_URL` + `FAMAPP_GATEWAY_API_KEY` in `.env`. AgriNex
   creates a session server-side, shows the exact payable amount (including
   unique paise) + UPI intent, and polls the gateway until PAID.
   ⚠️ Read the audit verdict + risks in `RESEARCH_REPORT.md` before using
   with real money (personal-account ToS, forged-email verification risk,
   KYC limits, no licence on the repo).

There is **no Razorpay** anywhere in v2.

## AI farmer bot

Set `GEMINI_API_KEY` in `.env` for real Gemini answers + photo diagnosis
(disease / pest damage / nutrient deficiency, with name + remedy).
Without a key, a clearly-labelled demo helper answers common symptom
questions and refuses to guess from photos. Off-topic questions are refused
in the user's language (guardrails in `lib/ai.js`).

## Configuration

Copy `.env.example` to `.env`. Keys needed for full features:
`GEMINI_API_KEY`, `FAMAPP_GATEWAY_URL/API_KEY`, `DATA_GOV_API_KEY`
(live mandi prices), `JWT_SECRET` + `ADMIN_BOOTSTRAP_KEY` (production),
`SUPPORT_PHONE/WHATSAPP`.

## Tests

Run `node tests/ui.mjs` for the interface regression checks. The HTTP suite below needs a disposable database.

```bash
AGRINEX_DB_FILE=/tmp/agrinex-test-db.json PORT=5000 node server.js   # terminal 1 (fresh DB file!)
PORT=5000 npm test                                                   # terminal 2
```

64 end-to-end HTTP checks: all roles, shop approval, server-side pricing
(fake-price tamper rejected), idempotent orders/payments, delivery OTP
wrong+correct, wallet credited once, cancel + stock restore, labour flow,
AI guardrails, 401/403 auth.

## Structure

```
server.js        API + static server (security headers, rate limits, state machine)
lib/store.js     JSON store: atomic writes, backup, corruption-safe, money ledger
lib/payments.js  Payment adapter: cod / demo / famapp (paise-integer)
lib/ai.js        Gemini bot + guardrails + demo fallback
lib/seed.js      Demo seed (labelled)
public/          interface scripts, local images, fonts, SVG icons and styles
data/            farm-products.json (507 master catalogue), local-db.json (runtime)
tests/e2e.mjs    End-to-end tests

```

## Before real launch (owner decisions)

Hosting + real database (Postgres), domain + HTTPS, FamApp pilot risk
decision or a licensed payment gateway, Gemini key, data.gov.in key,
SMS/OTP provider, seller pesticide-licence verification, remove demo data.
Details + costs in `RESEARCH_REPORT.md`.
