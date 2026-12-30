'use strict';
// Shared shell, state and transport. Native links keep checkout and product filters deep-linkable.
const $ = (s, scope = document) => scope.querySelector(s);
const $$ = (s, scope = document) => [...scope.querySelectorAll(s)];
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const STATIC_DEMO =
  document.documentElement.dataset.mode === 'preview' ||
  location.hostname.endsWith('github.io') ||
  location.protocol === 'file:';
const LANG_LABEL = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };
function read(key, otherwise) {
  try {
    const data = localStorage.getItem('agrinex_' + key);
    return data === null ? otherwise : typeof otherwise === 'string' ? data : JSON.parse(data);
  } catch {
    return otherwise;
  }
}
function write(key, value) {
  try {
    const k = 'agrinex_' + key;
    if (value == null) localStorage.removeItem(k);
    else localStorage.setItem(k, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {}
}
let lang = read('lang', '') || navigator.language.split('-')[0];
if (!Object.hasOwn(LANG_LABEL, lang)) lang = 'en';
let user = STATIC_DEMO ? null : read('user', null),
  token = STATIC_DEMO ? '' : read('token', '');
const cartKey = STATIC_DEMO ? 'previewCart' : 'cart';
let cart = read(cartKey, []),
  saved = read(STATIC_DEMO ? 'demoSaved' : 'saved', []);
if (!Array.isArray(cart)) cart = [];
if (!Array.isArray(saved)) saved = [];
let config = {
  paymentModes: { cod: true, demo: false, famapp: false },
  aiMode: 'demo',
  deliveryCharge: 100,
  handlingCharge: 50,
};
const t = (key, vars = {}) =>
  (window.I18N[lang][key] || window.I18N.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
const tr = (en, hi, mr) => ({ en, hi, mr })[lang];
const demoMessage = () =>
  tr(
    'Browse sample shops and preview your bill. Sign-in, orders and payments need the connected app.',
    'नमूने की दुकानें देखें और बिल का अनुमान लगाएँ। लॉगिन, ऑर्डर और पेमेंट के लिए पूरा ऐप चाहिए।',
    'नमुना दुकानं पाहा आणि बिलाचा अंदाज घ्या. लॉगिन, ऑर्डर आणि पेमेंटसाठी पूर्ण ॲप लागेल.',
  );
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const desktop = matchMedia('(hover:hover) and (pointer:fine)');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const encoded = encodeURIComponent;
const headerLink = (href, label) =>
  `<a class="link" href="${href}">${esc(label)} ${icon('chevron-right', 17)}</a>`;
const closeLabel = () => esc(t('common.close'));
const skeleton = (n) => Array.from({ length: n }, () => '<div class="skel" aria-hidden="true"></div>').join('');
const emptyState = (ic, text, action = '') =>
  `<div class="empty"><i>${icon(ic, 38)}</i><h3>${esc(text)}</h3>${action}</div>`;
const demoLabel = () => tr('Demo preview', 'डेमो देखें', 'डेमो पाहा');
const notice = (msg, ic = 'info') => `<p class="note">${icon(ic, 18)}<span>${esc(msg)}</span></p>`;
const demoBadge = () =>
  STATIC_DEMO
    ? `<button class="demo" data-info>${icon('info', 16)}<span class="full-label">${demoLabel()}</span><span class="brief-label">${t('common.demo')}</span></button>`
    : '';
const pageTitle = (title, back = 'home', extra = '') =>
  `<div class="page-title"><a class="round" href="#/${back}" aria-label="${esc(t('common.back'))}">${icon('chevron-left', 23)}</a><h1>${esc(title)}</h1>${extra || demoBadge()}</div>`;
const brand = () =>
  `<div class="logo"><img src="assets/mark.svg" width="40" height="40" alt=""><span>Agri<span>Nex</span></span></div>`;
const places = [
  ['Nashik, Maharashtra', 'नाशिक, महाराष्ट्र', 'नाशिक, महाराष्ट्र', 19.9975, 73.7898],
  ['Pimpalgaon Baswant', 'पिंपलगाँव बसवंत', 'पिंपळगाव बसवंत', 20.1652, 73.9871],
  ['Lasalgaon', 'लासलगांव', 'लासलगाव', 20.142, 74.227],
  ['Niphad', 'निफाड', 'निफाड', 20.078, 74.107],
];
let place = Number(read('place', '0')),
  gps;
if (!places[place]) place = 0;
const placeLabel = () =>
  gps ? tr('Current location', 'मौजूदा जगह', 'सध्याचे ठिकाण') : tr(...places[place].slice(0, 3));
const locationParams = () =>
  new URLSearchParams({
    lat: gps?.latitude ?? places[place][3],
    lon: gps?.longitude ?? places[place][4],
  }).toString();
const locationButton = () =>
  `<button class="place" data-location>${icon('map-pin', 18)}<span>${esc(placeLabel())}</span>${icon('chevron-down', 16)}</button>`;
const demoShops = [
  {
    id: 'demo-shop-1',
    name: 'Suresh Agro Center',
    ownerName: 'Suresh Patil',
    village: 'Pimpalgaon Baswant',
    isOpen: true,
    rating: 4.6,
    phone: '',
  },
  {
    id: 'demo-shop-2',
    name: 'Vijay Krishi Seva Kendra',
    ownerName: 'Vijay Shinde',
    village: 'Niphad',
    isOpen: true,
    rating: 4.4,
    phone: '',
  },
];
const demoProducts = [
  ['ACORELI', '1 Kg', 'Fungicide', 'Syngenta', 849, 'Propineb 70% WP', 'product-images/acoreli.svg', 0],
  ['ROKO', '1 Kg', 'Fungicide', 'Biostadt', 1338, 'Thiophanate Methyl 70% WP', '', 0],
  ['KAVACH', '250 gm', 'Fungicide', 'Syngenta', 469, 'Chlorothalonil 75% WP', 'product-images/kavach.svg', 0],
  [
    'ALIKA',
    '80 ml',
    'Insecticide',
    'Syngenta',
    281,
    'Thiamethoxam + Lambda-cyhalothrin',
    'product-images/alika.svg',
    0,
  ],
  [
    'PROCLAIM XTRA',
    '300 ml',
    'Insecticide',
    'Crystal Crop Protection',
    906,
    'Emamectin Benzoate + Lufenuron',
    'product-images/proclaim-xtra.svg',
    0,
  ],
  ['Nano Urea 500ml (Iffco)', '', 'Fertilizer', 'Iffco', 95, '', '', 0],
  [
    'Merivon',
    '80 ml',
    'Fungicide',
    'BASF',
    1137,
    'Fluxapyroxad + Pyraclostrobin',
    'product-images/merivon.svg',
    1,
  ],
  [
    'Fusion',
    '250 gm',
    'Insecticide',
    'Advance Pesticides',
    650,
    'Emamectin Benzoate 5% SG',
    'product-images/fusion.svg',
    1,
  ],
  [
    'DETECT',
    '250 ml',
    'Fungicide',
    'Advance Pesticides',
    750,
    'Difenoconazole 25% EC',
    'product-images/detect.svg',
    1,
  ],
  ['Actra', '250 gm', 'Insecticide', '', 380, 'Thiamethoxam 25% WG', 'product-images/actra.svg', 1],
  [
    'MATADOR',
    '500 ml',
    'Insecticide',
    'Syngenta',
    475,
    'Lambda-cyhalothrin 4.9% CS',
    'product-images/matador.svg',
    1,
  ],
].map((p, i) => ({
  id: 'demo-p' + i,
  name: p[0],
  pack: p[1],
  category: p[2],
  brand: p[3],
  price: p[4],
  composition: p[5],
  image: p[6],
  shopId: demoShops[p[7]].id,
  shopName: demoShops[p[7]].name,
  stock: 20,
}));
async function demoApi(path, opts = {}) {
  const [route, qs] = path.split('?');
  const q = new URLSearchParams(qs || '');
  if (route === '/api/config')
    return {
      paymentModes: { cod: true, demo: true, famapp: false },
      aiMode: 'demo',
      deliveryCharge: 100,
      handlingCharge: 50,
      staticDemo: true,
    };
  if (route === '/api/public/shops') {
    const coords = [
      [20.166, 73.988],
      [20.083, 74.103],
    ];
    return {
      shops: demoShops
        .map((shop, i) => {
          const [x, y] = coords[i];
          const distanceKm = q.has('lat')
            ? Math.round(
                1110 *
                  Math.hypot(
                    x - Number(q.get('lat')),
                    (y - Number(q.get('lon'))) * Math.cos((x * Math.PI) / 180),
                  ),
              ) / 10
            : null;
          return { ...shop, distanceKm, productCount: demoProducts.filter((p) => p.shopId === shop.id).length };
        })
        .sort((a, b) => a.distanceKm - b.distanceKm),
    };
  }
  if (route === '/api/public/products') {
    let list = demoProducts;
    if (q.get('shopId')) list = list.filter((p) => p.shopId === q.get('shopId'));
    if (q.get('category')) list = list.filter((p) => p.category === q.get('category'));
    if (q.get('q'))
      list = list.filter((p) =>
        [p.name, p.brand, p.category, p.composition].join(' ').toLowerCase().includes(q.get('q').toLowerCase()),
      );
    return { products: list, categories: [...new Set(demoProducts.map((p) => p.category))] };
  }
  if (route === '/api/mandi') {
    const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    return {
      source: 'sample-demo',
      note: 'Demo rates — confirm before selling.',
      prices: [
        {
          commodity: 'कांदा (Onion)',
          market: 'Lasalgaon APMC',
          minPrice: 1400,
          maxPrice: 2100,
          modalPrice: 1800,
          unit: '₹/quintal',
          date: today,
        },
        {
          commodity: 'द्राक्ष (Grapes)',
          market: 'Nashik APMC',
          minPrice: 4500,
          maxPrice: 7500,
          modalPrice: 6000,
          unit: '₹/quintal',
          date: today,
        },
        {
          commodity: 'टोमॅटो (Tomato)',
          market: 'Nashik APMC',
          minPrice: 800,
          maxPrice: 1600,
          modalPrice: 1200,
          unit: '₹/quintal',
          date: today,
        },
      ],
    };
  }
  if (route === '/api/schemes')
    return {
      schemes: [
        {
          title: 'PM-KISAN Samman Nidhi',
          titleMr: 'पीएम-किसान सन्मान निधी',
          titleHi: 'पीएम-किसान सम्मान निधि',
          desc: '₹6,000 per year in 3 instalments to eligible farmer families.',
          link: 'https://pmkisan.gov.in',
          lastVerified: 'demo',
        },
        {
          title: 'PM Fasal Bima Yojana',
          titleMr: 'पीएम पीक विमा योजना',
          titleHi: 'पीएम फसल बीमा योजना',
          desc: 'Crop insurance for notified crops — check the official portal for dates.',
          link: 'https://pmfby.gov.in',
          lastVerified: 'demo',
        },
        {
          title: 'MahaDBT Farmer Schemes',
          titleHi: 'महाडीबीटी किसान योजनाएँ',
          titleMr: 'महाडीबीटी शेतकरी योजना',
          desc: 'State support for irrigation, farm ponds and equipment in Maharashtra.',
          link: 'https://mahadbt.maharashtra.gov.in/Farmer',
        },
        {
          title: 'myScheme',
          titleHi: 'मेरी योजना',
          titleMr: 'माझी योजना',
          desc: 'Find government schemes based on your eligibility.',
          link: 'https://www.myscheme.gov.in',
        },
      ],
    };
  if (route === '/api/labour/teams')
    return {
      teams: [
        {
          id: 'demo-team-1',
          name: 'Balu ani Team',
          village: 'Lasalgaon',
          count: 8,
          work: 'द्राक्ष छाटणी / कांदा लागवड',
          rate: 450,
          leaderMobile: '',
          status: 'online',
        },
      ],
    };
  if (route === '/api/weather') {
    const lat = q.get('lat') || 20.1652,
      lon = q.get('lon') || 73.9871;
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=5`,
      { signal: AbortSignal.timeout(9500) },
    );
    if (!r.ok) throw new Error(demoMessage());
    const w = await r.json();
    w.source = 'Open-Meteo (live)';
    return w;
  }
  if (route === '/api/ai/chat') return { mode: 'demo', reply: sampleReply(opts.body) };
  if (route === '/api/announcements') return { announcements: [] };
  throw new Error(demoMessage());
}
async function api(path, opts = {}) {
  if (STATIC_DEMO && path.startsWith('/api/')) return demoApi(path, opts);
  const r = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && token) {
    user = null;
    token = '';
    write('token', null);
    write('user', null);
    renderNav();
  }
  if (!r.ok || !r.headers.get('content-type')?.includes('application/json'))
    throw new Error(data.message || t('common.error'));
  return data;
}

function toast(msg, undo) {
  const el = $('#toast');
  clearTimeout(el.timer);
  el.inert = false;
  el.replaceChildren(document.createTextNode(msg));
  if (undo) {
    const b = document.createElement('button');
    b.innerHTML = icon('undo-2', 17) + tr('Undo', 'वापस', 'पूर्ववत');
    b.onclick = () => {
      el.classList.remove('show');
      el.inert = true;
      el.replaceChildren();
      undo();
    };
    el.append(b);
  }
  el.classList.add('show');
  el.timer = setTimeout(
    () => {
      el.classList.remove('show');
      el.inert = true;
      el.replaceChildren();
    },
    undo ? 4800 : 3000,
  );
}
const dialog = $('#modal');
function openDialog(title, html, custom = '') {
  dialog.className = custom;
  dialog.innerHTML = `<div class="modal-top"><h2 id="dialogTitle">${esc(title)}</h2><button class="round" data-dismiss aria-label="${closeLabel()}">${icon('x', 21)}</button></div>${html}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.onclick = (e) => {
  if (
    e.target.closest('[data-dismiss],a[href]') ||
    (e.target === dialog &&
      (e.offsetX < 0 || e.offsetY < 0 || e.offsetX > dialog.clientWidth || e.offsetY > dialog.clientHeight))
  )
    dialog.close();
};
function pickLanguage() {
  openDialog(
    tr('Choose language', 'भाषा चुनें', 'भाषा निवडा'),
    Object.entries(LANG_LABEL)
      .map(
        ([id, label]) =>
          `<button lang="${id}" class="choice ${id === lang ? 'chosen' : ''}" data-lang="${id}">${label}${icon(id === lang ? 'circle-check' : 'circle-dot')}</button>`,
      )
      .join(''),
  );
  $$('[data-lang]', dialog).forEach(
    (b) =>
      (b.onclick = () => {
        lang = b.dataset.lang;
        write('lang', lang);
        dialog.close();
        router();
      }),
  );
}
function pickLocation() {
  openDialog(
    t('common.location'),
    `<button class="choice" id="detect">${icon('locate-fixed')}${tr('Use current location', 'मेरी लोकेशन लें', 'माझे ठिकाण वापरा')}</button>
    <p id="gpsMsg" class="msg err" role="status"></p>${places.map((p, i) => `<button class="choice ${!gps && place === i ? 'chosen' : ''}" data-place="${i}">${tr(...p.slice(0, 3))}${icon(!gps && place === i ? 'circle-check' : 'map-pin')}</button>`).join('')}`,
  );
  $$('[data-place]', dialog).forEach(
    (b) =>
      (b.onclick = () => {
        place = Number(b.dataset.place);
        gps = null;
        write('place', String(place));
        dialog.close();
        router();
      }),
  );
  $('#detect').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const msg = $('#gpsMsg');
    msg.textContent = t('common.loading');
    const pos = await getCoords();
    if (!dialog.open || !btn.isConnected) return;
    if (!pos) {
      msg.textContent = tr(
        'Location unavailable. Choose a town.',
        'लोकेशन नहीं मिली। शहर चुनें।',
        'ठिकाण सापडले नाही. गाव निवडा.',
      );
      btn.disabled = false;
      return;
    }
    gps = pos;
    dialog.close();
    router();
  };
}
function getCoords() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p.coords),
      () => resolve(null),
      { timeout: 7000, maximumAge: 300000 },
    );
  });
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-info]'))
    openDialog(
      demoLabel(),
      `<p>${demoMessage()}</p><p class="meta">${tr('Mandi prices and AI replies are examples. Weather comes from Open-Meteo when available.', 'मंडी भाव और AI के जवाब उदाहरण हैं। मौसम की जानकारी Open-Meteo से मिलती है।', 'बाजारभाव आणि AI उत्तरे नमुने आहेत. हवामान Open-Meteo कडून मिळते.')}</p><a href="#/help" class="btn">${icon('headset')} ${t('nav.help')}</a>`,
    );
  if (e.target.closest('[data-location]')) pickLocation();
});
const pages = {
  home: ['house', 'nav.home'],
  shop: ['store', 'nav.shop'],
  ai: ['sparkles', 'nav.ai'],
  orders: ['package', 'nav.orders'],
  help: ['headset', 'nav.help'],
};
function renderNav() {
  const path = location.hash.slice(2).split('?')[0] || 'home';
  const selected = { cart: 'shop', shops: 'shop', checkout: 'shop', dashboard: 'orders' }[path] || path;
  for (const nav of $$('.nav')) {
    const isMobile = nav.id === 'mobileNav';
    if (nav.dataset.lang !== lang) {
      nav.innerHTML =
        `<span class="indicator"></span>` +
        Object.entries(pages)
          .map(([id, [ic, key]]) => {
            const short = {
              home: tr('Home', 'होम', 'होम'),
              orders: tr('Orders', 'ऑर्डर', 'ऑर्डर'),
              ai: tr('Ask AI', 'AI पूछें', 'AI मदत'),
            };
            return `<a href="#/${id}" data-link="${id}">${icon(ic, isMobile ? 23 : 19)}${esc((isMobile && short[id]) || t(key))}</a>`;
          })
          .join('');
      nav.dataset.lang = lang;
    }
    $$('a', nav).forEach((a) => {
      if (a.dataset.link === selected) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }
  $('#langPill').innerHTML =
    icon('globe', 19) +
    `<span>${LANG_LABEL[lang]}</span><b>${lang.toUpperCase()}</b>` +
    icon('chevron-down', 15);
  $('#langPill').setAttribute('aria-label', t('nav.language') + ' · ' + LANG_LABEL[lang]);
  const auth = $('#authBtn');
  auth.href = user ? (user.role === 'farmer' ? '#/orders' : '#/dashboard') : '#/auth';
  auth.innerHTML =
    icon('user-round', 18) + `<span>${user ? esc(user.name.split(' ')[0]) : t('auth.login')}</span>`;
  auth.setAttribute('aria-label', user ? t('nav.profile') : t('auth.login'));
  updateIndicators();
  renderCartBar();
}
function updateIndicators() {
  $$('.nav,.tabs').forEach((list) => {
    const active = $('[aria-current=page],.active', list),
      bar = $('.indicator,.thumb', list);
    if (!bar) return;
    bar.style.opacity = active ? '1' : '0';
    if (!active) return;
    bar.style.transform = 'translateX(' + active.offsetLeft + 'px)';
    bar.style.width = active.offsetWidth + 'px';
  });
}
const resizeIndicators = new ResizeObserver(updateIndicators);
function bindTabs(tabs, select) {
  const buttons = $$('button', tabs);
  function mark(b) {
    buttons.forEach((el) => {
      el.setAttribute('aria-pressed', el === b);
      el.classList.toggle('active', el === b);
    });
    updateIndicators();
    if (tabs.scrollWidth > tabs.clientWidth)
      tabs.scrollTo({
        left: b.offsetLeft + b.offsetWidth / 2 - tabs.clientWidth / 2,
        behavior: reduced.matches ? 'instant' : 'smooth',
      });
  }
  buttons.forEach(
    (b) =>
      (b.onclick = () => {
        mark(b);
        select(b);
      }),
  );
  if (buttons.length) mark($('.active', tabs) || buttons[0]);
  resizeIndicators.observe(tabs);
}
function reveal() {
  $$('.reveal:not(.in)').forEach((el) => {
    if (reduced.matches || el.getBoundingClientRect().top < innerHeight) el.classList.add('in');
    else observer.observe(el);
  });
}
const observer = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('in');
        observer.unobserve(e.target);
      }
    }),
  { rootMargin: '60px' },
);
function countUp(el, target, from = 0) {
  if (!el) return;
  const start = performance.now();
  cancelAnimationFrame(el.frame);
  function step(now) {
    const p = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - start) / 480));
    el.textContent = inr(p === 1 ? target : Math.round(from + (target - from) * (1 - (1 - p) ** 3)));
    if (p < 1 && el.isConnected) el.frame = requestAnimationFrame(step);
  }
  step(start);
}
function shopCard(s) {
  const name = esc(s.name),
    url = '#/shop?shop=' + encoded(s.id),
    photo = /vijay/i.test(s.name) ? 'right' : '';
  const summary = [s.village, s.distanceKm != null ? s.distanceKm + ' km' : ''].filter(Boolean).join(' · ');
  return `<article class="shop-card reveal">
   <a class="visit" href="${url}"><div class="store-img ${photo}" aria-hidden="true"></div>
   <div class="shop-copy"><div class="shop-labels"><span class="status ${s.isOpen ? '' : 'closed'}">${t(s.isOpen ? 'shop.open' : 'shop.closed')}</span>${s.rating ? `<span class="rating">${icon('star', 16)} ${esc(s.rating)}</span>` : ''}</div>
   <h3>${name}</h3><div class="meta">${icon('map-pin', 15)} ${esc(summary)}</div>
   <div class="store-owner">${esc(s.ownerName)} · ${esc(s.productCount)} ${tr('products', 'उत्पाद', 'उत्पादने')}</div></div><span class="shop-next">${icon('chevron-right')}</span></a>
   ${s.phone ? `<a class="store-call" href="tel:${esc(s.phone)}">${icon('phone', 16)} ${t('shop.call')}</a>` : ''}</article>`;
}
async function loadStores(el, limit) {
  try {
    const { shops } = await api('/api/public/shops?' + locationParams());
    el.innerHTML = shops.length
      ? shops.slice(0, limit).map(shopCard).join('')
      : emptyState('store', t('shop.noShops'));
    reveal();
  } catch (e) {
    el.innerHTML = emptyState('wifi-off', e.message);
  }
}
function screenStores(app) {
  app.innerHTML =
    pageTitle(t('home.nearbyShops')) +
    locationButton() +
    `<div id="shopList" class="stores">${skeleton(2)}</div>`;
  loadStores($('#shopList', app));
}
function screenHome(app) {
  const services = [
    [
      'mandi',
      'trending-up',
      tr('Mandi rates', 'मंडी भाव', 'बाजारभाव'),
      tr('Crop prices', 'फसल की कीमतें', 'पिकांचे दर'),
    ],
    ['weather', 'cloud-sun', t('home.weather'), tr('5-day forecast', '5 दिन का अनुमान', '5 दिवसांचा अंदाज')],
    [
      'labour',
      'users-round',
      tr('Farm labour', 'खेत मज़दूर', 'शेतमजूर'),
      tr('Find workers', 'मज़दूर खोजें', 'मजूर शोधा'),
    ],
    [
      'schemes',
      'landmark',
      tr('Govt. schemes', 'सरकारी योजनाएँ', 'सरकारी योजना'),
      tr('Farmer benefits', 'किसान लाभ', 'शेतकरी लाभ'),
    ],
  ];
  const headline = tr(
    'Your farm,<br>all in <em>one place.</em>',
    'आपकी खेती,<br><em>सब एक जगह।</em>',
    'तुमची शेती,<br><em>सर्व एकाच ठिकाणी.</em>',
  );
  app.innerHTML = `<section class="hero">
   <picture><source media="(max-width:800px)" srcset="assets/field-small.webp"><img class="landscape" alt="" fetchpriority="high" src="assets/field.webp"></picture>
   <div class="hero-copy">${locationButton()}<h1>${headline}</h1>
   <div class="hero-actions">
    <a class="btn primary" href="#/shop">${icon('shopping-basket', 21)}${tr('Shop supplies', 'खरीदारी करें', 'खरेदी करा')}</a>
    <a class="btn glass" href="#/ai">${icon('sparkles', 20)}${t('nav.ai')}</a>
   </div></div>${demoBadge()}</section>
   <section class="home-section"><div class="section-head"><h2>${tr('Farm services', 'खेती की सेवाएँ', 'शेती सेवा')}</h2></div>
   <div class="services">${services
     .map(
       ([id, ic, title, sub], i) => `<a class="service ${id}" href="#/${id}" style="--i:${i}">
    <i>${icon(ic, 23)}</i><span class="art art-${id}"></span><h3>${title}</h3><span class="sub">${sub}</span></a>`,
     )
     .join('')}</div></section>
   <section class="home-section"><div class="section-head"><h2>${esc(t('home.nearbyShops'))}</h2>${headerLink('#/shops', tr('View all', 'सभी देखें', 'सर्व पहा'))}</div>
     <div id="shopList" class="stores">${skeleton(2)}</div></section>
   <section class="home-section"><div class="section-head"><h2>${tr('Farm supplies', 'खेती का सामान', 'शेती साहित्य')}</h2>${headerLink('#/shop', tr('Shop all', 'दुकान देखें', 'दुकान पाहा'))}</div>
   <div class="products" id="homeProducts">${skeleton(4)}</div></section>
   <footer>${brand()}${STATIC_DEMO ? `<button data-info>${icon('info', 16)}${demoLabel()}</button>` : ''}${headerLink('#/help', t('nav.help'))}</footer>`;
  loadStores($('#shopList', app), 2);
  const homeProducts = $('#homeProducts', app);
  api('/api/public/products')
    .then(({ products }) => {
      if (!app.isConnected) return;
      const picks = products.slice(0, 4);
      homeProducts.innerHTML = picks.length
        ? picks.map(productCard).join('')
        : emptyState('store', t('shop.noShops'));
      bindProducts(homeProducts, picks);
      reveal();
    })
    .catch((e) => (homeProducts.innerHTML = emptyState('wifi-off', e.message)));
  if (desktop.matches && !reduced.matches) {
    const photo = $('.landscape', app);
    window.onscroll = () => {
      if (reduced.matches) {
        photo.style.transform = '';
        return;
      }
      if (photo.isConnected && scrollY < 700)
        photo.style.transform = `translateY(${Math.min(14, scrollY * 0.055)}px) scale(1.075)`;
    };
    window.onscroll();
    $$('.hero-actions a', app).forEach((a) => {
      a.onpointermove = (e) => {
        if (reduced.matches) return;
        const r = a.getBoundingClientRect();
        a.style.translate = `${(e.clientX - r.left - r.width / 2) * 0.06}px ${(e.clientY - r.top - r.height / 2) * 0.12}px`;
      };
      a.onpointerleave = () => (a.style.translate = '');
    });
  }
}
async function router() {
  if (dialog.open) dialog.close();
  window.onscroll = null;
  window.speechSynthesis?.cancel();
  observer.disconnect();
  resizeIndicators.disconnect();
  $$('.nav').forEach((nav) => resizeIndicators.observe(nav));
  const [route, query] = (location.hash.slice(2) || 'home').split('?');
  const routes = {
    home: screenHome,
    shops: screenStores,
    shop: screenShop,
    cart: screenCart,
    checkout: screenCheckout,
    orders: screenOrders,
    ai: screenAI,
    mandi: screenMandi,
    weather: screenWeather,
    schemes: screenSchemes,
    labour: screenLabour,
    auth: screenAuth,
    help: screenHelp,
    dashboard: screenDashboard,
  };
  const path = Object.hasOwn(routes, route) ? route : 'home';
  document.documentElement.lang = lang;
  document.body.dataset.route = path;
  renderNav();
  window.scrollTo({ top: 0, behavior: 'instant' });
  const panel = document.createElement('div');
  panel.className = 'screen ' + path + '-screen';
  $('#app').replaceChildren(panel);
  $('#app').focus({ preventScroll: true });
  const titles = {
    cart: 'cart.title',
    checkout: 'checkout.title',
    auth: 'auth.login',
    shops: 'home.nearbyShops',
    mandi: 'mandi.title',
    schemes: 'schemes.title',
    weather: 'weather.title',
    labour: 'labour.title',
    dashboard: 'dashboard.title',
  };
  document.title = 'AgriNex · ' + t(pages[path]?.[1] || titles[path]);
  try {
    await routes[path](panel, new URLSearchParams(query));
  } catch (err) {
    panel.innerHTML = emptyState('wifi-off', err.message, headerLink('#/home', t('nav.home')));
  }
  if (panel.isConnected) {
    reveal();
    updateIndicators();
  }
}
window.addEventListener('DOMContentLoaded', async () => {
  $('#langPill').onclick = pickLanguage;
  try {
    config = await api('/api/config');
  } catch {
    toast(t('common.error'));
  }
  window.addEventListener('hashchange', router);
  window.addEventListener('storage', (e) => {
    if (e.key === 'agrinex_' + cartKey) {
      const rows = read(cartKey, []);
      if (!Array.isArray(rows)) return;
      cart = rows;
      renderCartBar();
      if (['cart', 'checkout'].includes(document.body.dataset.route)) {
        if (cart.length && document.body.dataset.route === 'checkout') location.hash = '#/cart';
        else router();
      } else if ($('[data-id]')) router();
    }
  });
  router();
  document.fonts.ready.then(updateIndicators);
  if (token)
    try {
      const { announcements } = await api('/api/announcements');
      if (announcements?.length) {
        $('#announcement').hidden = false;
        $('#announcement').textContent = announcements[0].message;
      }
    } catch {}
  if ('serviceWorker' in navigator && location.protocol !== 'file:')
    navigator.serviceWorker.register('sw.js').catch(() => {});
});
