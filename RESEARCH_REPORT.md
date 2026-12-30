# AgriNex — Analysis, Research & Fresh Build Report
**30 Dec 2026 · Coordinator + 17 child agents (13 research, i18n, QA, UI-library verdict, checklist)**
Full research files: `research/01–15*.md` (~59,000 words). Code: `agri_proj/` (README inside).

## 1. What the zip was
87 files, Node/Express + vanilla frontend, JSON storage. Farmer marketplace:
farmer / shopkeeper / delivery / labour / admin, GPS nearby shops, cart →
order → delivery OTP + tracking, Razorpay UPI + COD hooks, weather / mandi /
schemes pages, 507-product master catalogue, price-list PDF, guide video,
15+ update notes (Part 3, 20 Dec 2026). It booted, but the DB was empty
(0 users, 0 shops, 0 listed products) — a farmer saw nothing.

## 2. Top audit findings in v1 (research/01 — 50 findings: 8 Critical, 16 High)
1. OAuth `?role=admin` — anyone could self-select admin.
2. Hardcoded first-admin bootstrap code in source; env key never read.
3. Fallback JWT secret + stale role claims in tokens.
4. Client-priced orders (fake ₹1 price accepted), `method:'upi'` = paid,
   negative quantities.
5. Payment verification replayable / not bound to order.
6. Delivery state machine could resurrect delivered orders and re-credit wallet.
7. Stored XSS + JWT in localStorage.
8. JSON DB corruption = silent wipe; lost-update races.
9. OTP/PII over-exposure; shop hijack on signup.
10. Two frontends: working SPA + 10 dead pages with zero JS. Fake/manual:
    market prices (1 seed row), schemes (6 hardcoded links), card payment
    collected card/CVV then refused.

**Verdict on v1: do not deploy, do not take real orders.** Hence fresh build.

## 3. Research summary (sources in each file)
- **Payment/FamPay (02, 11):** FamPay = FamApp (Trio/FamX), consumer prepaid
  wallet + UPI `@fam`, min-KYC ₹10k/month load + ₹10k max balance, full-KYC
  ₹2L cap. **No official merchant API.** The open-source FamApp Gateway
  (github.com/UmangSattawan/famapp-gateway) is backdoor-free but **forgeable
  as-is**: IMAP poller never checks sender/SPF/DKIM and trusts Spam folder —
  anyone who knows the Gmail can email a fake "You received ₹X" and mint
  PAID; webhook has no HMAC, empty API key = endpoints open; UTR not
  deduplicated; no LICENSE; FamApp ToS = personal use only. **Do not use
  as-is for real money** — P0 fixes listed in research/11.
- **Production (03):** JSON breaks on deployment before scale. Pilot $0:
  Cloudflare Pages + Render Singapore + Neon Singapore + Cloudinary;
  or Oracle Always-Free India VM + Postgres. First paid ~$5–12/mo.
- **UX audit (04):** order path 10–14 taps, login wall, English-first tiny
  type (205/302 fonts <14px), no bottom nav, checkout trust breakers.
- **Domain data (05):** Mandi = data.gov.in Agmarknet API (free key, daily);
  weather Open-Meteo (non-commercial only — flag for launch); schemes =
  curated official links, never collect Aadhaar/OTP; real SMS OTP needs
  TRAI DLT (~₹5,900 + docs) — use in-app code / email OTP meanwhile;
  pesticide online sale needs seller licence verification (Rule 10E).
- **Competitors (06):** DeHaat/AgroStar/BigHaat etc. are phygital; AgriNex's
  edge = independent nearby shopkeeper + labour + delivery OTP. Nashik wedge:
  COD-first, Marathi voice UX, grape spray same-day.
- **Farmer design (07):** text-only UIs unusable for low-literacy users
  (Medhi et al. TOCHI 2011); DeHaat only 12–15% app orders, rest helpline →
  Call/WhatsApp first-class. Spec applied: 17–18px body, ≥52px targets,
  60px primary buttons, bottom nav, AAA contrast, Marathi default, ≤300KB.
- **Farmer problems (08):** fake inputs systemic in Maharashtra (2,003/13,472
  fertiliser samples failed); udhaar lock-in; 1 extension worker/1,162
  holdings; Lasalgaon onion crash; labour ₹300→₹500/day.
- **AI features (09, 12):** catalogue lacks pest/dose/PHI fields — main
  blocker for advice. Gemini Flash free tier for chat/photo; dose only from
  verified label or refuse; Nashik crops/diseases knowledge base written.
- **Multi-language (10):** flat keys, Marathi-first picker (Nashik 72.42%
  Marathi), Latin digits, loanwords ऑर्डर/डिलिव्हरी, COD as full sentence.
- **OSS repos (13):** ~23 repos surveyed; no mature permissive India farmer
  marketplace to fork. Patterns borrowed (ideas only, licences respected):
  order state machine + OTP, atomic stock, append-only ledger, photo→
  confidence→remedy flow, dictionary i18n, PWA cache. No code copied.
- **UI libraries reel (14):** Vengeance/Animate/Forge/UI Lora = React/shadcn
  ecosystems — adopting = build step + framework on farmer phones. **Verdict:
  adopt none; Uiverse CSS-only selectively.** Patterns re-implemented in CSS.

## 4. Reel design lessons applied (proof in public/app.css + app.js)
Button squeeze+spring press, sliding tab indicator (position+width),
count-up numbers with tabular-nums, scroll reveal, basket-fly to cart,
sticky cart/order bar, skeleton shimmer loading, receipt-style order
confirmation, connected order-progress stepper, hold-to-confirm cancel
(900ms), animated empty states, real-time form feedback (password/mobile
ticks), interruptible animations, reduced-motion respected. Skipped on
purpose: magnetic buttons/cursor spotlight (desktop-only, meaningless on
touch), theme switching (light-only for sunlight), particle bursts
(distraction), swipe-to-action (hidden gesture, low-literacy risk).

## 5. What was built fresh (agri_proj/)
Reused: 507 master catalogue, product images, green branding, feature set,
price-list PDF, guide video. New code: `server.js`, `lib/store.js`
(atomic writes, backup, corruption-safe, append-only money ledger),
`lib/payments.js`, `lib/ai.js`, `lib/seed.js`, `public/` SPA
(index/app.js/app.css/i18n.js), PWA manifest + service worker, tests.
Old code + notes in `legacy/`. Dead v1 pages now redirect to the SPA.

Features working: guest browsing (no login wall), language picker
मराठी/हिन्दी/English (162 keys × 3, parity-checked), nearby approved shops
with distance, search + voice search (hi/mr/en), single-shop cart,
server-priced checkout (delivery ₹100 + handling ₹50 shown upfront),
COD / demo UPI / FamApp UPI, order stepper + big OTP, shopkeeper
dashboard (master-catalogue add, accept/ready/reject), delivery
(online/GPS, accept/pickup/out/OTP-deliver, wallet), labour teams +
requests, mandi (labelled sample + live with data.gov.in key), weather
live + spray ok/no, schemes with official links, AI bot, admin
(approve shops/delivery, block users, announcements, mandi entry,
complaints, audit log), complaints, help with Kisan Call Centre 1800-180-1551.

Page weight: 96KB raw, **~25.5KB gzip** total (index+css+js+i18n).

## 6. Payment status — today vs needs Kunal
- **Today:** COD full flow ✅. Demo UPI ✅ (labelled, replicates FAM_
  session + unique-paise + 5-min expiry). FamApp adapter ✅ wired to the
  audited gateway contract (backend-only create/poll/cancel, never sends
  `note`, exact payable amount shown, idempotent PAID).
- **Needs Kunal (secure vault only, never chat):** FamApp UPI ID + merchant
  name, dedicated Gmail + App Password (2SV) for the gateway, gateway API
  key, MacroDroid if used, wallet KYC tier. Plus decision: accept
  personal-account ToS/forge risk for a capped pilot (after P0 fixes in
  research/11 + repo licence permission), or move to a licensed gateway.
  No Razorpay anywhere.

## 7. AI bot
System prompt "AgriNex Mitra" (`lib/ai.js`): farming-only scope; photo
diagnosis covering **disease, pest damage AND nutrient deficiency** with
name/signs/confidence/alternatives/remedy/photo-to-confirm; never invent
dose; escalate to agriculture officer/KVK/Kisan Call Centre; simple
EN/HI/MR, ~180 words. Local off-topic pre-filter + refusal in user's
language. `GEMINI_API_KEY` in .env → real Gemini (gemini-2.5-flash);
no key → labelled demo helper, photo demo refuses to guess.
Tested: cricket question refused (HI), prompt-injection refused (EN),
Marathi grape mildew question answered, photo demo labelled.

## 8. Test proof (loop build→test→fix→retest)
- E2E `tests/e2e.mjs`: **64 passed, 0 failed** (run twice): all role
  signups, shop approval visibility, fake-₹1 price rejected (total ₹950
  enforced), idempotent order + payment replay, OTP wrong rejected /
  correct delivered, wallet ₹100 credited once, replay 409, cancel stock
  restore, labour flow, AI refusal/farming/photo, admin 403/401,
  role=admin signup rejected.
- Manual: weather live (Pimpalgaon 16.9°C at test time), mandi sample
  labelled, AI guardrails EN/HI/MR, fresh-DB boot seeds 2 shops/11 products.
- Screenshots: not captured (no headless browser on this VM) — **unverified
  visually**; parent can screenshot via live browser at phone size.

## 9. Product-break checklist
**Checked 93 · Pass 34 · Fail 34 · N/A 19 · Unverified 6** (research/15 full
table; items 53–56, 98–100 missing from Kunal's screenshots — not invented).
Fixed after audit + e2e re-run 64/64: home-tile inline-onclick CSP break,
demo credentials card gated to demo mode, seed password removed from logs,
guest API field whitelisting (products/labour), logout now revokes token
server-side (tokenVersion). Still open before real launch: password reset
(no email/SMS provider yet), demo seed must stay off in production
(NODE_ENV=production), paid-order refund execution (manual queue only),
FamApp forge risk, AI spend cap, Terms/Privacy pages, receipt/UTR view,
support contact env, legacy/ excluded from deploy bundle.

## 10. Decisions only Kunal can make
1. FamApp pilot: accept ToS/forge risk + P0 fixes, or licensed gateway?
2. Provide via secure vault: FamApp UPI ID, dedicated Gmail + App Password,
   Gemini API key, data.gov.in key, support phone/WhatsApp.
3. Hosting/DB choice (Oracle India VM ₹0 vs Render+Neon pilot), domain.
4. Gateway repo licence permission from its author.
5. Checklist frames 53–56, 98–100.
6. Real shop onboarding + pesticide licence verification process.
7. Remove demo data/accounts before launch; Open-Meteo commercial licence
   or WeatherAPI switch.

## Agent counts per phase
Phase 1 analyse: 1 · Phase 2 research: 13 parallel · Phases 3–7 build:
coordinator + i18n agent + QA agent · Phase 8 loop-test/checklist:
QA + checklist + UI-library agents. **Total 17 child agents + coordinator.**

## 11. UI/UX swarm round (Phase 9, Kunal 07:07–07:11 IST)
5 more agents (research/16–20; total 22 child + coordinator): premium
patterns, laptop layout, mobile handling, visual audit (~60 drifts found:
159 emoji icons, no focus/hover, 1 breakpoint, token bypass), lightweight
libraries beyond the reel (Pico/Open Props/Shoelace/Lit/Alpine/htmx/daisyUI/
Bulma/icons — verdict: no framework; adapt Open Props tokens ~1KB, adopt
Lucide SVG sprite next, Animista keyframes). Applied in app.css polish
layer: tokens+shadows, focus-visible AAA, hover lift desktop-only,
768/1024/1440 breakpoints (main 1080→1200→1280px, product grid 2→3 cols,
floating nav pill + centred cart bar on laptop, tiles 3→6 cols),
≤380px guards, pill/chip/stepper size fixes, hero treatment from Reel 7
(Kopp): bold typography + minimal staggered reveal + sprout watermark,
no heavy video, reduced-motion safe. QA high bugs also fixed: duplicate-
line oversell, cancelled-order payment, shop accepting unpaid online
order, delivery reject scoping. E2E 64/64 after polish; gzip ~26.5KB.
Screenshots phone+laptop: NOT captured (no headless browser on VM) —
parent to capture via live browser; visual premium claim unverified
until then. Emoji→SVG icon sprite is the top remaining visual upgrade.
