'use strict';
/* AgriNex v2 frontend — farmer-first, mobile-first, EN/HI/MR.
   Guest browsing, big targets, bottom nav, sliding tabs, basket fly,
   count-up, scroll reveal, skeleton shimmer, receipt confirmation,
   connected order progress, real-time input feedback, hold-to-confirm
   for cancel, animated empty states. All user data escaped (no XSS). */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN');
let lang = localStorage.getItem('agrinex_lang') || '';
let user = JSON.parse(localStorage.getItem('agrinex_user') || 'null');
let token = localStorage.getItem('agrinex_token') || '';
let cart = JSON.parse(localStorage.getItem('agrinex_cart') || '[]');
let config = { paymentModes: { cod: true, demo: true, famapp: false }, aiMode: 'demo', deliveryCharge: 100, handlingCharge: 50 };
const t = k => (window.I18N?.[lang]?.[k] || window.I18N?.en?.[k] || k);
const LANG_LABEL = { mr: 'मराठी', hi: 'हिन्दी', en: 'English' };

/* Static demo mode: GitHub Pages / file:// has no Express backend.
   Public screens get clearly-labelled demo data; orders/auth/AI never fake
   a real result — they say the full app needs the backend. */
const STATIC_DEMO = location.hostname.endsWith('github.io') || location.protocol === 'file:';
const DEMO_MSG = {
  mr: 'हा फक्त डेमो प्रिव्ह्यू आहे. ऑर्डर/लॉगिनसाठी पूर्ण AgriNex ॲप (backend) लागेल.',
  hi: 'यह सिर्फ़ डेमो प्रिव्यू है। ऑर्डर/लॉगिन के लिए पूरा AgriNex ऐप (backend) चाहिए।',
  en: 'This is a demo preview only. Orders/login need the full AgriNex app (backend).'
};
const demoShops = [
  { id: 'demo-shop-1', name: 'Suresh Agro Center (Demo)', ownerName: 'Suresh Patil', village: 'Pimpalgaon Baswant', isOpen: true, productCount: 8, rating: 4.6, phone: '' },
  { id: 'demo-shop-2', name: 'Vijay Krishi Seva Kendra (Demo)', ownerName: 'Vijay Shinde', village: 'Niphad', isOpen: true, productCount: 7, rating: 4.4, phone: '' }
];
const demoProducts = [
  ['ACORELI', '1 Kg', 'Fungicide', 'Syngenta', 849, 'Propineb 70% WP', 'product-images/acoreli.svg', 0],
  ['ROKO', '1 Kg', 'Fungicide', 'Biostadt', 1338, 'Thiophanate Methyl 70% WP', '', 0],
  ['KAVACH', '250 gm', 'Fungicide', 'Syngenta', 469, 'Chlorothalonil 75% WP', 'product-images/kavach.svg', 0],
  ['ALIKA', '80 ml', 'Insecticide', 'Syngenta', 281, 'Thiamethoxam + Lambda-cyhalothrin', 'product-images/alika.svg', 0],
  ['PROCLAIM XTRA', '300 ml', 'Insecticide', 'Crystal Crop Protection', 906, 'Emamectin Benzoate + Lufenuron', 'product-images/proclaim-xtra.svg', 0],
  ['Nano Urea 500ml (Iffco)', '', 'Fertilizer', 'Iffco', 95, '', '', 0],
  ['Merivon', '80 ml', 'Fungicide', 'BASF', 1137, 'Fluxapyroxad + Pyraclostrobin', 'product-images/merivon.svg', 1],
  ['Fusion', '250 gm', 'Insecticide', 'Advance Pesticides', 650, 'Emamectin Benzoate 5% SG', 'product-images/fusion.svg', 1],
  ['DETECT', '250 ml', 'Fungicide', 'Advance Pesticides', 750, 'Difenoconazole 25% EC', 'product-images/detect.svg', 1],
  ['Actra', '250 gm', 'Insecticide', '', 380, 'Thiamethoxam 25% WG', 'product-images/actra.svg', 1],
  ['MATADOR', '500 ml', 'Insecticide', 'Syngenta', 475, 'Lambda-cyhalothrin 4.9% CS', 'product-images/matador.svg', 1]
].map((p, i) => ({ id: 'demo-p' + i, name: p[0], pack: p[1], category: p[2], brand: p[3], price: p[4], composition: p[5], image: p[6], shopId: demoShops[p[7]].id, shopName: demoShops[p[7]].name, stock: 20 }));
async function demoApi(path, opts = {}) {
  const [route, qs] = path.split('?');
  const q = new URLSearchParams(qs || '');
  if (route === '/api/config') return { paymentModes: { cod: true, demo: true, famapp: false }, aiMode: 'demo', deliveryCharge: 100, handlingCharge: 50, staticDemo: true };
  if (route === '/api/public/shops') return { shops: demoShops };
  if (route === '/api/public/products') {
    let list = demoProducts;
    if (q.get('shopId')) list = list.filter(p => p.shopId === q.get('shopId'));
    if (q.get('category')) list = list.filter(p => p.category === q.get('category'));
    if (q.get('q')) list = list.filter(p => (p.name + p.brand + p.category).toLowerCase().includes(q.get('q').toLowerCase()));
    return { products: list, categories: [...new Set(demoProducts.map(p => p.category))] };
  }
  if (route === '/api/mandi') {
    const today = new Date().toISOString().slice(0, 10);
    return { source: 'sample-demo', note: 'Demo rates — confirm before selling.', prices: [
      { commodity: 'कांदा (Onion)', market: 'Lasalgaon APMC', minPrice: 1400, maxPrice: 2100, modalPrice: 1800, unit: '₹/quintal', date: today },
      { commodity: 'द्राक्ष (Grapes)', market: 'Nashik APMC', minPrice: 4500, maxPrice: 7500, modalPrice: 6000, unit: '₹/quintal', date: today },
      { commodity: 'टोमॅटो (Tomato)', market: 'Nashik APMC', minPrice: 800, maxPrice: 1600, modalPrice: 1200, unit: '₹/quintal', date: today }
    ] };
  }
  if (route === '/api/schemes') return { schemes: [
    { title: 'PM-KISAN Samman Nidhi', titleMr: 'पीएम-किसान सन्मान निधी', titleHi: 'पीएम-किसान सम्मान निधि', desc: '₹6,000 per year in 3 instalments to eligible farmer families.', link: 'https://pmkisan.gov.in', lastVerified: 'demo' },
    { title: 'PM Fasal Bima Yojana', titleMr: 'पीएम पीक विमा योजना', titleHi: 'पीएम फसल बीमा योजना', desc: 'Crop insurance for notified crops — check the official portal for dates.', link: 'https://pmfby.gov.in', lastVerified: 'demo' }
  ] };
  if (route === '/api/labour/teams') return { teams: [
    { id: 'demo-team-1', name: 'Balu ani Team (Demo)', village: 'Lasalgaon', count: 8, work: 'द्राक्ष छाटणी / कांदा लागवड', rate: 450, leaderMobile: '', status: 'online' }
  ] };
  if (route === '/api/weather') {
    const lat = q.get('lat') || 20.1652, lon = q.get('lon') || 73.9871;
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m&daily=temperature_2m_min,temperature_2m_max,precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=5`);
    if (!r.ok) throw new Error(DEMO_MSG[lang] || DEMO_MSG.en);
    const w = await r.json(); w.source = 'Open-Meteo (live)';
    return w;
  }
  if (route === '/api/ai/chat') return { mode: 'demo', reply: DEMO_MSG[lang] || DEMO_MSG.en };
  if (route === '/api/announcements') return { announcements: [] };
  throw new Error(DEMO_MSG[lang] || DEMO_MSG.en);
}
async function api(path, opts = {}) {
  if (STATIC_DEMO && path.startsWith('/api/')) return demoApi(path, opts);
  const r = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || 'Error');
  return data;
}
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3200);
}
function saveCart() { localStorage.setItem('agrinex_cart', JSON.stringify(cart)); renderCartBar(); renderNav(); }
function cartCount() { return cart.reduce((n, i) => n + i.qty, 0); }
function cartTotal() { return cart.reduce((n, i) => n + i.price * i.qty, 0); }
function renderCartBar() {
  const bar = $('#cartBar');
  if (!cartCount() || location.hash.startsWith('#/cart') || location.hash.startsWith('#/checkout')) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  bar.innerHTML = `<span>🛒 ${cartCount()} · ${inr(cartTotal())}</span><span>${esc(t('cart.title'))} →</span>`;
  bar.onclick = () => location.hash = '#/cart';
}
function renderNav() {
  const route = location.hash || '#/home';
  const items = [
    ['#/home', '🏠', t('nav.home')], ['#/shop', '🏪', t('nav.shop')],
    ['#/ai', '🤖', t('nav.ai')], ['#/orders', '📦', t('nav.orders')], ['#/help', '📞', t('nav.help')]
  ];
  $('#bottomNav').innerHTML = items.map(([href, ic, label]) =>
    `<a href="${href}" class="${route.startsWith(href) ? 'active' : ''}"><span class="ic">${ic}</span>${esc(label)}${href === '#/shop' && cartCount() ? `<span class="cart-count">${cartCount()}</span>` : ''}</a>`).join('');
  $('#langPill').textContent = LANG_LABEL[lang] || 'मराठी';
  $('#authBtn').textContent = user ? ('👤 ' + user.name.split(' ')[0]) : t('auth.login');
}
function reveal() {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08 });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));
}
function countUp(el, target) {
  if (!el) return;
  const start = performance.now(), dur = 700;
  const step = now => {
    const p = Math.min(1, (now - start) / dur);
    el.textContent = inr(Math.round(target * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function basketFly(fromEl) {
  if (!fromEl || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = fromEl.getBoundingClientRect(), nav = $('#bottomNav').getBoundingClientRect();
  const fly = document.createElement('div');
  fly.className = 'fly'; fly.textContent = '🧺';
  fly.style.left = a.left + 'px'; fly.style.top = a.top + 'px';
  document.body.appendChild(fly);
  requestAnimationFrame(() => {
    fly.style.left = (nav.left + nav.width * .3) + 'px';
    fly.style.top = (nav.top + 6) + 'px';
    fly.style.transform = 'scale(.5)'; fly.style.opacity = '.4';
  });
  setTimeout(() => fly.remove(), 700);
}
const skeleton = n => Array.from({ length: n }, () => '<div class="skel"></div>').join('');
const emptyState = (ic, text, btn) => `<div class="empty reveal in"><span class="ic">${ic}</span>${esc(text)}${btn || ''}</div>`;

/* ---------------- screens ---------------- */
async function screenHome(app) {
  app.innerHTML = `
    <section class="hero reveal in">
      <h1>${esc(t('home.heroTitle'))}</h1><p>${esc(t('home.heroSub'))}</p>
      <a class="btn" href="#/shop">🏪 ${esc(t('home.nearbyShops'))}</a>
    </section>
    <div class="tiles">
      <button class="tile reveal" data-go="#/shop"><span class="ic">🧴</span>${esc(t('nav.shop'))}<small>${esc(t('home.categories'))}</small></button>
      <button class="tile reveal" data-go="#/ai"><span class="ic">🤖</span>${esc(t('home.aiBot'))}<small>${config.aiMode === 'demo' ? esc(t('ai.demoMode')) : 'Gemini AI'}</small></button>
      <button class="tile reveal" data-go="#/weather"><span class="ic">🌦️</span>${esc(t('home.weather'))}</button>
      <button class="tile reveal" data-go="#/mandi"><span class="ic">📊</span>${esc(t('home.mandi'))}</button>
      <button class="tile reveal" data-go="#/labour"><span class="ic">👨‍🌾</span>${esc(t('home.labour'))}</button>
      <button class="tile reveal" data-go="#/schemes"><span class="ic">🏛️</span>${esc(t('home.schemes'))}</button>
    </div>
    <h2 class="sec">${esc(t('home.nearbyShops'))}</h2><div id="shopList">${skeleton(2)}</div>`;
  reveal();
  try {
    const pos = await new Promise(r => navigator.geolocation?.getCurrentPosition(p => r(p.coords), () => r(null), { timeout: 2500 }) || r(null));
    const { shops } = await api('/api/public/shops' + (pos ? `?lat=${pos.latitude}&lon=${pos.longitude}` : ''));
    $('#shopList').innerHTML = shops.length ? shops.map(shopCard).join('')
      : emptyState('🏪', t('common.error'));
  } catch (e) { $('#shopList').innerHTML = emptyState('📶', e.message); }
  reveal();
}
function shopCard(s) {
  return `<article class="card reveal">
    <h3 style="margin:0;font-size:21px">🏪 ${esc(s.name)}
      <span class="badge ${s.isOpen ? 'open' : 'closed'}">${esc(s.isOpen ? t('shop.open') : t('shop.closed'))}</span></h3>
    <div class="meta" style="color:var(--muted)">${esc(s.ownerName)} · ${esc(s.village)}${s.distanceKm != null ? ' · ' + s.distanceKm + ' km' : ''} · ${s.productCount} ${esc(t('shop.products'))}${s.rating ? ' · ⭐ ' + s.rating : ''}</div>
    <div style="display:flex;gap:10px;margin-top:12px">
      <a class="btn small" style="flex:1" href="#/shop?shop=${encodeURIComponent(s.id)}">${esc(t('shop.products'))}</a>
      ${s.phone ? `<a class="btn small secondary" href="tel:${esc(s.phone)}">📞 ${esc(t('shop.call'))}</a>` : ''}
    </div></article>`;
}
let shopState = { q: '', category: '', shopId: '' };
async function screenShop(app, params) {
  shopState.shopId = params.get('shop') || '';
  app.innerHTML = `<h2 class="sec">🏪 ${esc(t('nav.shop'))}</h2>
    <div class="searchbar"><input id="q" type="search" placeholder="🔍 ${esc(t('common.search'))}" value="${esc(shopState.q)}">
    <button id="voiceBtn" type="button" aria-label="Voice search">🎤</button></div>
    <div class="tabs" id="catTabs"><div class="thumb"></div></div>
    <div id="prodList">${skeleton(3)}</div>`;
  const load = async () => {
    const qs = new URLSearchParams();
    if (shopState.q) qs.set('q', shopState.q);
    if (shopState.category) qs.set('category', shopState.category);
    if (shopState.shopId) qs.set('shopId', shopState.shopId);
    try {
      const { products, categories } = await api('/api/public/products?' + qs);
      renderTabs(categories);
      $('#prodList').innerHTML = products.length ? products.map(productCard).join('')
        : emptyState('🧴', t('cart.empty'));
      bindProducts(); reveal();
    } catch (e) { $('#prodList').innerHTML = emptyState('📶', e.message); }
  };
  function renderTabs(categories) {
    const cats = ['', ...categories];
    const tabs = $('#catTabs');
    tabs.innerHTML = '<div class="thumb"></div>' + cats.map(c =>
      `<button data-cat="${esc(c)}" class="${shopState.category === c ? 'active' : ''}">${esc(c || t('common.viewAll'))}</button>`).join('');
    const move = () => {
      const active = tabs.querySelector('button.active'), thumb = tabs.querySelector('.thumb');
      if (active && thumb) { thumb.style.left = active.offsetLeft + 'px'; thumb.style.width = active.offsetWidth + 'px'; }
    };
    requestAnimationFrame(move);
    tabs.querySelectorAll('button').forEach(b => b.onclick = () => { shopState.category = b.dataset.cat; load(); });
  }
  let deb;
  $('#q').addEventListener('input', e => { clearTimeout(deb); deb = setTimeout(() => { shopState.q = e.target.value; load(); }, 350); });
  $('#voiceBtn').onclick = () => voiceSearch(text => { $('#q').value = text; shopState.q = text; load(); });
  load();
}
function productCard(p) {
  const inCart = cart.find(i => i.id === p.id);
  return `<article class="pcard reveal">
    <div class="thumb-img">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : '🧴'}</div>
    <div style="flex:1">
      <h3>${esc(p.name)}</h3>
      <div class="meta">${esc(p.brand)} · ${esc(p.pack)} · ${esc(p.category)}</div>
      <div class="meta">${esc(p.composition || '')}</div>
      <div class="meta">🏪 ${esc(p.shopName)}</div>
      <div class="price">${inr(p.price)}</div>
      ${p.stock <= 0 ? `<span class="badge closed">${esc(t('product.outOfStock'))}</span>`
        : inCart ? `<span class="qty"><button data-dec="${esc(p.id)}">−</button><b>${inCart.qty}</b><button data-inc="${esc(p.id)}">+</button></span>`
        : `<button class="btn small" data-add='${esc(JSON.stringify({ id: p.id, name: p.name, price: p.price, shopId: p.shopId, shopName: p.shopName }))}'>🛒 ${esc(t('product.addToCart'))}</button>`}
      ${p.stock > 0 && p.stock <= 5 ? `<div class="meta">⚠️ ${p.stock} ${esc(t('product.left'))}</div>` : ''}
    </div></article>`;
}
function bindProducts() {
  document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
    const item = JSON.parse(b.dataset.add);
    if (cart.length && cart[0].shopId !== item.shopId) { toast(t('cart.oneShop')); return; }
    cart.push({ ...item, qty: 1 }); saveCart(); basketFly(b); router();
  });
  document.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => {
    const i = cart.find(x => x.id === b.dataset.inc); if (i) i.qty++; saveCart(); router();
  });
  document.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => {
    const i = cart.find(x => x.id === b.dataset.dec);
    if (i) { i.qty--; if (i.qty <= 0) cart = cart.filter(x => x.id !== i.id); }
    saveCart(); router();
  });
}
function screenCart(app) {
  if (!cart.length) { app.innerHTML = emptyState('🛒', t('cart.empty'), `<br><a class="btn" href="#/shop">${esc(t('nav.shop'))}</a>`); return; }
  const subtotal = cartTotal(), grand = subtotal + config.deliveryCharge + config.handlingCharge;
  app.innerHTML = `<h2 class="sec">🛒 ${esc(t('cart.title'))}</h2>
    ${cart.map(i => `<article class="pcard"><div style="flex:1"><h3>${esc(i.name)}</h3>
      <div class="meta">${esc(i.shopName)}</div><div class="price">${inr(i.price * i.qty)}</div></div>
      <span class="qty"><button data-dec="${esc(i.id)}">−</button><b>${i.qty}</b><button data-inc="${esc(i.id)}">+</button></span></article>`).join('')}
    <div class="receipt">
      <div class="row"><span>${esc(t('cart.total'))}</span><b>${inr(subtotal)}</b></div>
      <div class="row"><span>${esc(t('cart.delivery'))}</span><b>${inr(config.deliveryCharge)}</b></div>
      <div class="row"><span>${esc(t('cart.handling'))}</span><b>${inr(config.handlingCharge)}</b></div>
      <div class="row total"><span>${esc(t('cart.grandTotal'))}</span><span class="count" id="grandCount">${inr(grand)}</span></div>
    </div>
    <a class="btn" href="#/checkout">${esc(t('cart.checkout'))} →</a>`;
  countUp($('#grandCount'), grand);
  bindProducts();
}
function screenCheckout(app) {
  if (!cart.length) { location.hash = '#/shop'; return; }
  if (!user) { location.hash = '#/auth?next=checkout'; return; }
  const subtotal = cartTotal(), grand = subtotal + config.deliveryCharge + config.handlingCharge;
  const modes = config.paymentModes;
  app.innerHTML = `<h2 class="sec">${esc(t('checkout.title'))}</h2>
    <label class="f">${esc(t('checkout.address'))}
      <textarea id="addr" rows="2">${esc(user.address || user.village || '')}</textarea></label>
    <h3>${esc(t('checkout.payment'))}</h3>
    <label class="radio-card sel"><input type="radio" name="pay" value="cod" checked>
      <span>💵 ${esc(t('checkout.cod'))}<small>${inr(grand)}</small></span></label>
    ${modes.famapp ? `<label class="radio-card"><input type="radio" name="pay" value="famapp">
      <span>📱 ${esc(t('checkout.upi'))}<small>UPI · FamApp</small></span></label>` : ''}
    ${modes.demo ? `<label class="radio-card"><input type="radio" name="pay" value="demo">
      <span>🧪 ${esc(t('checkout.demo'))}<small>${esc(t('common.demo'))}</small></span></label>` : ''}
    <div class="receipt"><div class="row total"><span>${esc(t('cart.grandTotal'))}</span><span>${inr(grand)}</span></div></div>
    <p class="msg" id="coMsg"></p>
    <button class="btn" id="placeBtn">${esc(t('checkout.placeOrder'))} · ${inr(grand)}</button>`;
  document.querySelectorAll('input[name=pay]').forEach(r => r.onchange = () =>
    document.querySelectorAll('.radio-card').forEach(c => c.classList.toggle('sel', c.contains(r) && r.checked)));
  $('#placeBtn').onclick = async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = '⏳ ' + t('common.loading');
    try {
      const mode = document.querySelector('input[name=pay]:checked').value;
      const out = await api('/api/orders', {
        method: 'POST',
        body: { items: cart.map(i => ({ id: i.id, qty: i.qty })), paymentMode: mode, address: $('#addr').value, idempotencyKey: 'co-' + Date.now() }
      });
      cart = []; saveCart();
      if (mode === 'cod') { location.hash = '#/orders'; toast('✅ ' + t('order.placed')); }
      else showPayment(app, out);
    } catch (err) { $('#coMsg').className = 'msg err'; $('#coMsg').textContent = err.message; btn.disabled = false; btn.textContent = t('checkout.placeOrder'); }
  };
}
function showPayment(app, out) {
  const p = out.payment, order = out.order;
  const payable = (p.payablePaise / 100).toFixed(2);
  app.innerHTML = `<h2 class="sec">📱 ${esc(t('checkout.upi'))}</h2>
    ${p.demo ? `<p><span class="badge demo">${esc(t('common.demo'))}</span></p>` : ''}
    <div class="card" style="text-align:center">
      <div class="meta">${esc(t('checkout.exactAmount'))}</div>
      <div class="price" style="font-size:38px">₹${payable}</div>
      <p>${esc(t('checkout.dontEditNote'))}<br><b>${esc(p.sessionId)}</b></p>
      ${p.upiIntent && !p.demo ? `<a class="btn" href="${esc(p.upiIntent)}">${esc(t('checkout.payNow'))}</a>` : ''}
      <p class="msg" id="payMsg">⏳ ${esc(t('common.loading'))}</p>
      ${p.demo ? `<button class="btn" id="demoPaid">✅ ${esc(t('checkout.demoPaid'))}</button>` : ''}
      <button class="btn secondary" id="checkPaid" style="margin-top:10px">${esc(t('checkout.checkPaid'))}</button>
    </div>`;
  const check = async confirmDemo => {
    try {
      const r = await api(`/api/orders/${order.id}/payment-status`, { method: 'POST', body: { confirmDemo: Boolean(confirmDemo) } });
      if (r.status === 'paid') { toast('✅ ' + t('order.placed')); location.hash = '#/orders'; }
      else $('#payMsg').textContent = '⏳ ' + t('checkout.waiting');
    } catch (e) { $('#payMsg').className = 'msg err'; $('#payMsg').textContent = e.message; }
  };
  $('#checkPaid').onclick = () => check(false);
  const dp = $('#demoPaid'); if (dp) dp.onclick = () => check(true);
  if (!p.demo) { const iv = setInterval(async () => { if (!document.body.contains($('#payMsg'))) return clearInterval(iv); check(false); }, 4000); }
}
const ORDER_STEPS = ['pending_shop', 'shop_accepted', 'ready_for_pickup', 'out_for_delivery', 'delivered'];
const STEP_ICON = { pending_shop: '🧾', shop_accepted: '🏪', ready_for_pickup: '📦', out_for_delivery: '🛵', delivered: '✅' };
async function screenOrders(app) {
  if (!user) { location.hash = '#/auth?next=orders'; return; }
  if (user.role !== 'farmer') { location.hash = '#/dashboard'; return; }
  app.innerHTML = `<h2 class="sec">📦 ${esc(t('nav.orders'))}</h2>${skeleton(2)}`;
  try {
    const { orders } = await api('/api/farmer/orders');
    app.innerHTML = `<h2 class="sec">📦 ${esc(t('nav.orders'))}</h2>` + (orders.length ? orders.map(o => {
      const idx = o.status === 'assigned' || o.status === 'picked_up' ? 3 : ORDER_STEPS.indexOf(o.status);
      return `<article class="card reveal">
        <b>${esc(o.id)}</b> · ${inr(o.total)} · <span class="badge ${o.paymentStatus === 'paid' || o.paymentStatus === 'cod_collected' ? 'open' : 'cod'}">${esc(o.paymentMode.toUpperCase())} ${esc(o.paymentStatus)}</span>
        <div>${o.items.map(i => esc(i.name) + ' ×' + i.qty).join(', ')}</div>
        ${o.status === 'cancelled' ? `<p class="msg err">${esc(t('order.status.cancelled'))}</p>` : `
        <div class="stepper">${ORDER_STEPS.map((s, i) =>
          `<div class="st ${i <= idx ? 'done' : ''}"><div class="dot">${STEP_ICON[s]}</div>${esc(t('order.status.' + s))}</div>`).join('')}</div>`}
        ${o.status === 'out_for_delivery' && o.otp ? `<div>${esc(t('order.otp'))}</div><div class="otp-big">${esc(o.otp)}</div><p class="meta">${esc(t('order.otpHelp'))}</p>` : ''}
        ${o.deliveryBoy ? `<p>🛵 ${esc(o.deliveryBoy.name)} <a href="tel:${esc(o.deliveryBoy.mobile)}">📞 ${esc(o.deliveryBoy.mobile)}</a></p>` : ''}
        ${['pending_shop', 'shop_accepted'].includes(o.status) ? `<button class="btn secondary" data-cancel="${esc(o.id)}">${esc(t('order.cancel'))} (hold)</button>` : ''}
      </article>`;
    }).join('') : emptyState('📦', t('cart.empty')));
    document.querySelectorAll('[data-cancel]').forEach(b => holdToConfirm(b, async () => {
      try { await api(`/api/orders/${b.dataset.cancel}/action`, { method: 'PUT', body: { action: 'cancel' } }); toast('✅'); router(); }
      catch (e) { toast(e.message); }
    }));
    reveal();
  } catch (e) { app.innerHTML = emptyState('📶', e.message); }
}
function holdToConfirm(btn, fn) {
  let timer;
  const start = e => { e.preventDefault(); btn.textContent = '⏳ …'; timer = setTimeout(fn, 900); };
  const cancel = () => { clearTimeout(timer); router(); };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', cancel);
  btn.addEventListener('pointerleave', () => clearTimeout(timer));
}
async function screenWeather(app) {
  app.innerHTML = `<h2 class="sec">🌦️ ${esc(t('weather.title'))}</h2>${skeleton(2)}`;
  try {
    const pos = await new Promise(r => navigator.geolocation?.getCurrentPosition(p => r(p.coords), () => r(null), { timeout: 2500 }) || r(null));
    const w = await api('/api/weather' + (pos ? `?lat=${pos.latitude}&lon=${pos.longitude}` : ''));
    const c = w.current, d = w.daily;
    const sprayOk = c.wind_speed_10m < 15 && c.precipitation === 0;
    app.innerHTML = `<h2 class="sec">🌦️ ${esc(t('weather.title'))}</h2>
      <div class="card reveal in" style="text-align:center">
        <div style="font-size:52px;font-weight:800">${Math.round(c.temperature_2m)}°C</div>
        <div>${esc(t('weather.rain'))}: ${c.precipitation} mm · 💨 ${Math.round(c.wind_speed_10m)} km/h · 💧 ${c.relative_humidity_2m}%</div>
        <p class="msg ${sprayOk ? 'ok' : 'err'}">${esc(sprayOk ? t('weather.sprayOk') : t('weather.sprayNo'))}</p>
      </div>
      ${d.time.map((day, i) => `<div class="mandi-row"><span>${esc(day)}</span>
        <span>${Math.round(d.temperature_2m_min[i])}° – ${Math.round(d.temperature_2m_max[i])}°C</span>
        <span>🌧️ ${d.precipitation_probability_max?.[i] ?? '–'}%</span></div>`).join('')}
      <p class="meta">${esc(w.source)}</p>`;
  } catch (e) { app.innerHTML = emptyState('🌦️', e.message); }
}
async function screenMandi(app) {
  app.innerHTML = `<h2 class="sec">📊 ${esc(t('mandi.title'))}</h2>${skeleton(3)}`;
  try {
    const { prices, source, note } = await api('/api/mandi');
    app.innerHTML = `<h2 class="sec">📊 ${esc(t('mandi.title'))}</h2>
      ${source === 'sample-demo' ? `<p><span class="badge demo">${esc(t('common.demo'))}</span></p>` : ''}
      ${prices.map(p => `<div class="mandi-row reveal"><span><b>${esc(p.commodity)}</b><br><small>${esc(p.market)} · ${esc(p.date)}</small></span>
        <span class="modal">${inr(p.modalPrice)}<br><small>${esc(p.unit)} · ${inr(p.minPrice)}–${inr(p.maxPrice)}</small></span></div>`).join('')}
      <p class="meta">${esc(note)} (${esc(source)})</p>`;
    reveal();
  } catch (e) { app.innerHTML = emptyState('📊', e.message); }
}
async function screenSchemes(app) {
  app.innerHTML = `<h2 class="sec">🏛️ ${esc(t('schemes.title'))}</h2>${skeleton(2)}`;
  const { schemes } = await api('/api/schemes');
  app.innerHTML = `<h2 class="sec">🏛️ ${esc(t('schemes.title'))}</h2>` + schemes.map(s => `
    <article class="card reveal"><h3 style="margin:0">${esc(lang === 'mr' ? s.titleMr : lang === 'hi' ? s.titleHi : s.title)}</h3>
    <p>${esc(s.desc)}</p><a class="btn small secondary" href="${esc(s.link)}" target="_blank" rel="noopener">🔗 ${esc(t('common.viewAll'))}</a>
    <div class="meta">✓ ${esc(s.lastVerified)}</div></article>`).join('');
  reveal();
}
async function screenLabour(app) {
  app.innerHTML = `<h2 class="sec">👨‍🌾 ${esc(t('labour.title'))}</h2>${skeleton(2)}`;
  const { teams } = await api('/api/labour/teams');
  app.innerHTML = `<h2 class="sec">👨‍🌾 ${esc(t('labour.title'))}</h2>` + (teams.length ? teams.map(tm => `
    <article class="card reveal"><h3 style="margin:0">👨‍🌾 ${esc(tm.name)}
      <span class="badge ${tm.status === 'online' ? 'open' : 'closed'}">${esc(tm.status)}</span></h3>
      <div class="meta">${esc(tm.village)} · ${tm.count} · ${esc(tm.work)}</div>
      <div class="price">${inr(tm.rate)}<small> / ${esc(t('labour.ratePerDay'))}</small></div>
      <div style="display:flex;gap:10px;margin-top:10px">
        <a class="btn small secondary" href="tel:${esc(tm.leaderMobile)}">📞 ${esc(tm.leaderMobile)}</a>
        <button class="btn small" data-req="${esc(tm.id)}">${esc(t('labour.request'))}</button>
      </div></article>`).join('') : emptyState('👨‍🌾', t('cart.empty')));
  document.querySelectorAll('[data-req]').forEach(b => b.onclick = async () => {
    if (!user) { location.hash = '#/auth?next=labour'; return; }
    try { const r = await api('/api/labour/requests', { method: 'POST', body: { teamId: b.dataset.req } }); toast('✅ ' + r.message); }
    catch (e) { toast(e.message); }
  });
  reveal();
}
function screenAI(app) {
  app.innerHTML = `<h2 class="sec">🤖 ${esc(t('ai.title'))}</h2>
    ${config.aiMode === 'demo' ? `<p><span class="badge demo">${esc(t('ai.demoMode'))}</span></p>` : ''}
    <div class="chips">
      <button class="chip" data-q="leaf">🍃 ${esc(t('ai.chipLeaf'))}</button>
      <button class="chip" data-q="yellow">🟡 ${esc(t('ai.chipYellow'))}</button>
      <button class="chip" data-q="spray">🧴 ${esc(t('ai.chipSpray'))}</button>
    </div>
    <div class="chat" id="chat">
      <div class="bubble bot">${esc(t('ai.hello'))}</div>
    </div>
    <p class="meta">${esc(t('ai.disclaimer'))}</p>
    <div class="chatbar">
      <button class="photo-btn" id="photoBtn" type="button" aria-label="Photo">📷</button>
      <input type="file" id="photoInput" accept="image/*" capture="environment" class="hidden">
      <input type="text" id="aiText" placeholder="${esc(t('ai.placeholder'))}">
      <button id="micBtn" type="button" aria-label="Voice">🎤</button>
      <button id="sendBtn" type="button" aria-label="Send">➤</button>
    </div>`;
  const chat = $('#chat');
  const add = (html, cls) => { const d = document.createElement('div'); d.className = 'bubble ' + cls; d.innerHTML = html; chat.appendChild(d); d.scrollIntoView({ behavior: 'smooth' }); return d; };
  async function ask(text, image) {
    if (text) add(esc(text), 'me');
    if (image) add(`<img src="${image}" alt="">`, 'me');
    const wait = add('⏳ …', 'bot');
    try {
      const r = await api('/api/ai/chat', { method: 'POST', body: { message: text || '', lang, image } });
      wait.innerHTML = esc(r.reply) + (r.mode !== 'ai' ? `<br><span class="badge demo">${esc(t('common.demo'))}</span>` : '');
      speak(r.reply);
    } catch (e) { wait.textContent = e.message; }
    wait.scrollIntoView({ behavior: 'smooth' });
  }
  $('#sendBtn').onclick = () => { const v = $('#aiText').value.trim(); if (v) { $('#aiText').value = ''; ask(v); } };
  $('#aiText').addEventListener('keydown', e => { if (e.key === 'Enter') $('#sendBtn').click(); });
  $('#photoBtn').onclick = () => $('#photoInput').click();
  $('#photoInput').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = img.width * scale; cv.height = img.height * scale;
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      ask($('#aiText').value.trim(), cv.toDataURL('image/jpeg', .82));
      $('#aiText').value = '';
    };
    img.src = url;
  };
  $('#micBtn').onclick = () => voiceSearch(text => { $('#aiText').value = text; });
  document.querySelectorAll('.chip').forEach(c => c.onclick = () => {
    const q = { leaf: t('ai.qLeaf'), yellow: t('ai.qYellow'), spray: t('ai.qSpray') }[c.dataset.q];
    ask(q);
  });
}
function voiceSearch(cb) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast(t('common.error')); return; }
  const r = new SR();
  r.lang = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN' }[lang] || 'mr-IN';
  r.onresult = e => cb(e.results[0][0].transcript);
  r.onerror = () => toast(t('common.error'));
  r.start(); toast('🎤 …');
}
function speak(text) {
  try {
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(String(text).slice(0, 300));
    u.lang = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN' }[lang] || 'mr-IN';
    const v = speechSynthesis.getVoices().find(v => v.lang === u.lang);
    if (!v && lang !== 'en') return; // never read Marathi in wrong voice silently
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (_) {}
}
function screenHelp(app) {
  app.innerHTML = `<h2 class="sec">📞 ${esc(t('help.title'))}</h2>
    <div class="card"><h3>☎️ ${esc(t('help.callCentre'))}</h3>
      <a class="btn" href="tel:18001801551">📞 1800-180-1551</a></div>
    ${config.whatsapp ? `<div class="card"><a class="btn wa" href="https://wa.me/${esc(config.whatsapp)}" target="_blank" rel="noopener">💬 WhatsApp</a></div>` : ''}
    <div class="card"><h3>${esc(t('help.complaint'))}</h3>
      <label class="f">${esc(t('help.subject'))}<input id="cSub"></label>
      <label class="f">${esc(t('help.message'))}<textarea id="cMsg" rows="3"></textarea></label>
      <button class="btn" id="cSend">${esc(t('ai.send'))}</button><p class="msg" id="cOut"></p></div>
    ${user ? `<button class="btn secondary" id="logoutBtn">${esc(t('auth.logout'))} (${esc(user.name)} · ${esc(user.role)})</button>` : ''}`;
  $('#cSend').onclick = async () => {
    if (!user) { location.hash = '#/auth?next=help'; return; }
    try {
      const r = await api('/api/complaints', { method: 'POST', body: { subject: $('#cSub').value, message: $('#cMsg').value } });
      $('#cOut').className = 'msg ok'; $('#cOut').textContent = '✅ ' + r.message;
    } catch (e) { $('#cOut').className = 'msg err'; $('#cOut').textContent = e.message; }
  };
  const lo = $('#logoutBtn');
  if (lo) lo.onclick = async () => { try { await api('POST','/api/auth/logout'); } catch(e){} user = null; token = ''; localStorage.removeItem('agrinex_user'); localStorage.removeItem('agrinex_token'); location.hash = '#/home'; router(); };
}
function screenAuth(app, params) {
  const next = params.get('next') || 'home';
  app.innerHTML = `<h2 class="sec">👤 ${esc(t('auth.login'))} / ${esc(t('auth.signup'))}</h2>
    <p class="meta">${esc(t('auth.guestNote'))}</p>
    <div class="tabs" id="authTabs"><div class="thumb"></div>
      <button data-tab="login" class="active">${esc(t('auth.login'))}</button>
      <button data-tab="signup">${esc(t('auth.signup'))}</button></div>
    <form id="authForm">
      <div id="signupFields" class="hidden">
        <label class="f">${esc(t('auth.name'))}<input id="aName" autocomplete="name"></label>
        <label class="f">${esc(t('auth.mobile'))}<input id="aMobile" inputmode="numeric" maxlength="10" autocomplete="tel"></label>
        <label class="f">${esc(t('auth.village'))}<input id="aVillage"></label>
        <label class="f">${esc(t('auth.role'))}<select id="aRole">
          <option value="farmer">${esc(t('auth.role.farmer'))}</option>
          <option value="shopkeeper">${esc(t('auth.role.shopkeeper'))}</option>
          <option value="delivery">${esc(t('auth.role.delivery'))}</option>
          <option value="labour">${esc(t('auth.role.labour'))}</option></select></label>
        <div id="shopFields" class="hidden">
          <label class="f">${esc(t('auth.shopName'))}<input id="aShopName"></label>
          <label class="f">${esc(t('auth.shopOwner'))}<input id="aShopOwner"></label>
        </div>
      </div>
      <label class="f">${esc(t('auth.email'))}<input id="aEmail" type="email" autocomplete="email" required></label>
      <label class="f">${esc(t('auth.password'))}<input id="aPass" type="password" autocomplete="current-password" required>
      <small id="passHint"></small></label>
      <p class="msg" id="authMsg"></p>
      <button class="btn" type="submit" id="authSubmit">${esc(t('auth.login'))}</button>
    </form>
    ${config.paymentModes&&config.paymentModes.demo?`<div class="card"><b>Demo:</b> farmer@agrinex.demo / shop@agrinex.demo / delivery@agrinex.demo / labour@agrinex.demo / admin@agrinex.demo<br>Password: <b>agrinex123</b></div>`:""}`;
  let mode = 'login';
  const tabs = $('#authTabs');
  const move = () => { const a = tabs.querySelector('button.active'), th = tabs.querySelector('.thumb'); th.style.left = a.offsetLeft + 'px'; th.style.width = a.offsetWidth + 'px'; };
  requestAnimationFrame(move);
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => {
    mode = b.dataset.tab;
    tabs.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b)); move();
    $('#signupFields').classList.toggle('hidden', mode === 'login');
    $('#authSubmit').textContent = mode === 'login' ? t('auth.login') : t('auth.signup');
  });
  $('#aRole').onchange = e => $('#shopFields').classList.toggle('hidden', e.target.value !== 'shopkeeper');
  // real-time input feedback (reel Part 2)
  $('#aPass').addEventListener('input', e => {
    const ok = e.target.value.length >= 8;
    $('#passHint').textContent = e.target.value ? (ok ? '✅' : '⚠️ 8+') : '';
    $('#passHint').style.color = ok ? 'var(--green)' : 'var(--amber)';
  });
  $('#aMobile').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10); });
  $('#authForm').onsubmit = async e => {
    e.preventDefault();
    const btn = $('#authSubmit'); btn.disabled = true;
    try {
      const body = mode === 'login'
        ? { email: $('#aEmail').value, password: $('#aPass').value }
        : { name: $('#aName').value, mobile: $('#aMobile').value, village: $('#aVillage').value, role: $('#aRole').value, shopName: $('#aShopName').value, shopOwnerName: $('#aShopOwner').value, email: $('#aEmail').value, password: $('#aPass').value };
      const out = await api('/api/auth/' + mode, { method: 'POST', body });
      if (out.pendingApproval) { $('#authMsg').className = 'msg ok'; $('#authMsg').textContent = out.message; return; }
      user = out.user; token = out.token;
      localStorage.setItem('agrinex_user', JSON.stringify(user));
      localStorage.setItem('agrinex_token', token);
      toast('✅ ' + out.message);
      location.hash = user.role === 'farmer' ? '#/' + next : '#/dashboard';
    } catch (err) { $('#authMsg').className = 'msg err'; $('#authMsg').textContent = err.message; }
    finally { btn.disabled = false; }
  };
}
/* role dashboards (shopkeeper / delivery / labour / admin) */
async function screenDashboard(app) {
  if (!user) { location.hash = '#/auth'; return; }
  app.innerHTML = `<h2 class="sec">👤 ${esc(user.name)} · ${esc(user.role)}</h2>${skeleton(2)}`;
  try {
    if (user.role === 'shopkeeper') return dashShop(app);
    if (user.role === 'delivery') return dashDelivery(app);
    if (user.role === 'labour') return dashLabour(app);
    if (user.role === 'admin') return dashAdmin(app);
    location.hash = '#/orders';
  } catch (e) { app.innerHTML = emptyState('📶', e.message); }
}
async function dashShop(app) {
  const d = await api('/api/shopkeeper/me');
  app.innerHTML = `<h2 class="sec">🏪 ${esc(d.shop.name)}</h2>
    <p><span class="badge ${d.shop.approvalStatus === 'approved' ? 'open' : 'demo'}">${esc(d.shop.approvalStatus)}</span>
    <button class="btn small secondary" id="openToggle">${d.shop.isOpen ? '🟢 ' + esc(t('shop.open')) : '🔴 ' + esc(t('shop.closed'))}</button></p>
    <div class="tiles">
      <div class="tile"><span class="ic">📦</span>${d.stats.totalOrders}<small>${esc(t('nav.orders'))}</small></div>
      <div class="tile"><span class="ic">⏳</span>${d.stats.pending}<small>Pending</small></div>
      <div class="tile"><span class="ic">💰</span><span class="count" id="salesCount">${inr(d.stats.deliveredSales)}</span><small>Sales</small></div>
      <div class="tile"><span class="ic">⚠️</span>${d.stats.lowStock}<small>Low stock</small></div>
    </div>
    <h2 class="sec">${esc(t('nav.orders'))}</h2>
    ${d.orders.map(o => `<article class="card"><b>${esc(o.id)}</b> · ${esc(o.farmerName)} · ${inr(o.total)} · ${esc(o.status)}
      <div>${o.items.map(i => esc(i.name) + ' ×' + i.qty).join(', ')}</div>
      ${o.status === 'pending_shop' ? `<button class="btn small" data-act="accept" data-id="${esc(o.id)}">✅ Accept</button>
        <button class="btn small secondary" data-act="reject" data-id="${esc(o.id)}">❌ Reject</button>` : ''}
      ${o.status === 'shop_accepted' ? `<button class="btn small" data-act="ready" data-id="${esc(o.id)}">📦 Ready for pickup</button>` : ''}
    </article>`).join('') || emptyState('📦', t('cart.empty'))}
    <h2 class="sec">${esc(t('shop.products'))}</h2>
    <div class="searchbar"><input id="masterQ" placeholder="🔍 Master catalogue (507)"><button id="masterBtn">🔍</button></div>
    <div id="masterList"></div>
    ${d.products.map(p => `<article class="pcard"><div style="flex:1"><h3>${esc(p.name)}</h3>
      <div class="price">${inr(p.price)}</div><div class="meta">Stock: ${p.stock}</div></div>
      <button class="btn small secondary" data-del="${esc(p.id)}">🗑️</button></article>`).join('')}`;
  countUp($('#salesCount'), d.stats.deliveredSales);
  $('#openToggle').onclick = async () => { await api('/api/shopkeeper/shop', { method: 'PUT', body: { isOpen: !d.shop.isOpen } }); router(); };
  document.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    try { await api(`/api/orders/${b.dataset.id}/action`, { method: 'PUT', body: { action: b.dataset.act } }); router(); }
    catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    await api('/api/shopkeeper/products/' + b.dataset.del, { method: 'DELETE' }); router();
  });
  $('#masterBtn').onclick = async () => {
    const { products } = await api('/api/shopkeeper/master-catalogue?q=' + encodeURIComponent($('#masterQ').value));
    $('#masterList').innerHTML = products.map(p => `<article class="pcard"><div style="flex:1">
      <h3>${esc(p.name)}</h3><div class="meta">${esc(p.brand)} · ${esc(p.pack)}</div>
      <div class="price">${inr(p.price)}</div></div>
      <button class="btn small" data-master="${esc(p.id)}">+ Add</button></article>`).join('');
    document.querySelectorAll('[data-master]').forEach(b => b.onclick = async () => {
      try { await api('/api/shopkeeper/products', { method: 'POST', body: { masterId: b.dataset.master, stock: 20 } }); toast('✅'); router(); }
      catch (e) { toast(e.message); }
    });
  };
}
async function dashDelivery(app) {
  const d = await api('/api/delivery/me');
  app.innerHTML = `<h2 class="sec">🛵 ${esc(user.name)}</h2>
    <div class="tiles">
      <div class="tile"><span class="ic">💰</span><span class="count" id="earnCount">${inr(d.earnings)}</span><small>Earnings</small></div>
      <button class="tile" id="onlineToggle"><span class="ic">${d.profile?.online ? '🟢' : '🔴'}</span>${d.profile?.online ? 'Online' : 'Offline'}<small>Tap to change</small></button>
    </div>
    <h2 class="sec">${esc(t('nav.orders'))}</h2>
    ${d.orders.map(o => `<article class="card"><b>${esc(o.id)}</b> · ${esc(o.village)} · ${inr(o.total)} · ${esc(o.status)}
      <div>${o.items.map(i => esc(i.name) + ' ×' + i.qty).join(', ')}</div>
      ${o.farmerMobile ? `<div>📞 <a href="tel:${esc(o.farmerMobile)}">${esc(o.farmerMobile)}</a> · ${esc(o.address)}</div>` : ''}
      ${o.status === 'ready_for_pickup' && !o.deliveryBoyId ? `<button class="btn small" data-act="accept" data-id="${esc(o.id)}">✅ Accept</button>` : ''}
      ${o.status === 'assigned' ? `<button class="btn small" data-act="pickup" data-id="${esc(o.id)}">📦 Pickup</button>` : ''}
      ${o.status === 'picked_up' ? `<button class="btn small" data-act="out_for_delivery" data-id="${esc(o.id)}">🛵 Out for delivery</button>` : ''}
      ${o.status === 'out_for_delivery' ? `<div style="display:flex;gap:8px;margin-top:10px">
        <input id="otp-${esc(o.id)}" inputmode="numeric" maxlength="6" placeholder="OTP" style="flex:1;min-height:56px;font-size:22px;text-align:center;border:2px solid var(--green);border-radius:12px">
        <button class="btn small" data-deliver="${esc(o.id)}">✅ Delivered</button></div>` : ''}
    </article>`).join('') || emptyState('🛵', t('cart.empty'))}`;
  countUp($('#earnCount'), d.earnings);
  $('#onlineToggle').onclick = async () => {
    const pos = await new Promise(r => navigator.geolocation?.getCurrentPosition(p => r(p.coords), () => r(null), { timeout: 2500 }) || r(null));
    await api('/api/delivery/status', { method: 'PUT', body: { online: !d.profile?.online, latitude: pos?.latitude, longitude: pos?.longitude } });
    router();
  };
  document.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    try { await api(`/api/orders/${b.dataset.id}/action`, { method: 'PUT', body: { action: b.dataset.act } }); router(); }
    catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-deliver]').forEach(b => b.onclick = async () => {
    try {
      await api(`/api/orders/${b.dataset.deliver}/action`, { method: 'PUT', body: { action: 'delivered', otp: $('#otp-' + b.dataset.deliver).value } });
      toast('✅ Delivered'); router();
    } catch (e) { toast(e.message); }
  });
}
async function dashLabour(app) {
  const { requests } = await api('/api/labour/requests');
  app.innerHTML = `<h2 class="sec">👨‍🌾 ${esc(t('labour.title'))}</h2>
    <form id="teamForm" class="card">
      <label class="f">Team name<input id="ltName" required></label>
      <label class="f">${esc(t('auth.village'))}<input id="ltVillage" required></label>
      <label class="f">Names (comma separated)<textarea id="ltNames" rows="2"></textarea></label>
      <label class="f">Count<input id="ltCount" type="number" min="1"></label>
      <label class="f">${esc(t('auth.mobile'))}<input id="ltMobile" maxlength="10"></label>
      <label class="f">${esc(t('labour.ratePerDay'))} ₹<input id="ltRate" type="number" min="0"></label>
      <label class="f">Work<input id="ltWork"></label>
      <p class="msg" id="ltMsg"></p><button class="btn">${esc(t('common.save'))}</button>
    </form>
    <h2 class="sec">Requests</h2>
    ${requests.map(r => `<article class="card"><b>${esc(r.farmerName)}</b> · ${esc(r.farmerVillage)} · ${esc(r.status)}
      <div>📞 <a href="tel:${esc(r.farmerMobile)}">${esc(r.farmerMobile)}</a></div>
      ${r.status === 'pending' ? `<button class="btn small" data-req="accepted" data-id="${esc(r.id)}">✅</button>
        <button class="btn small secondary" data-req="rejected" data-id="${esc(r.id)}">❌</button>` : ''}
    </article>`).join('') || emptyState('👨‍🌾', t('cart.empty'))}`;
  $('#teamForm').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/api/labour/team', { method: 'PUT', body: { name: $('#ltName').value, village: $('#ltVillage').value, labourNames: $('#ltNames').value, count: Number($('#ltCount').value), leaderMobile: $('#ltMobile').value, rate: Number($('#ltRate').value), work: $('#ltWork').value } });
      toast('✅'); router();
    } catch (err) { $('#ltMsg').className = 'msg err'; $('#ltMsg').textContent = err.message; }
  };
  document.querySelectorAll('[data-req]').forEach(b => b.onclick = async () => {
    await api('/api/labour/requests/' + b.dataset.id, { method: 'PUT', body: { status: b.dataset.req } }); router();
  });
}
async function dashAdmin(app) {
  const [ov, shops, users, complaints] = await Promise.all([
    api('/api/admin/overview'), api('/api/admin/shops'), api('/api/admin/users'), api('/api/admin/complaints')]);
  const s = ov.stats;
  app.innerHTML = `<h2 class="sec">🛡️ Admin</h2>
    <div class="tiles">
      <div class="tile"><span class="ic">👨‍🌾</span>${s.farmers}<small>Farmers</small></div>
      <div class="tile"><span class="ic">🏪</span>${s.shops} (${s.pendingShops} pending)<small>Shops</small></div>
      <div class="tile"><span class="ic">📦</span>${s.orders}<small>Orders</small></div>
      <div class="tile"><span class="ic">💰</span>${inr(s.deliveredSales)}<small>Sales · 5% = ${inr(s.commissionDue)}</small></div>
    </div>
    <h2 class="sec">🏪 Shops</h2>
    ${shops.shops.map(sh => `<article class="card"><b>${esc(sh.name)}</b> · ${esc(sh.village)} · ${esc(sh.approvalStatus)}
      ${sh.approvalStatus === 'pending' ? `<div style="display:flex;gap:8px;margin-top:8px">
        <button class="btn small" data-shop="approved" data-id="${esc(sh.id)}">✅ Approve</button>
        <button class="btn small secondary" data-shop="rejected" data-id="${esc(sh.id)}">❌ Reject</button></div>` : ''}
    </article>`).join('')}
    <h2 class="sec">👥 Users</h2>
    ${users.users.map(u => `<article class="card"><b>${esc(u.name)}</b> · ${esc(u.role)} · ${esc(u.status)}<br>
      <small>${esc(u.email)} · ${esc(u.mobile)}</small>
      ${u.role !== 'admin' ? `<button class="btn small secondary" data-user="${esc(u.id)}" data-status="${u.status === 'blocked' ? 'active' : 'blocked'}">${u.status === 'blocked' ? 'Unblock' : 'Block'}</button>` : ''}
    </article>`).join('')}
    <h2 class="sec">📢 Announcement</h2>
    <div class="card"><label class="f">Message<textarea id="annMsg" rows="2"></textarea></label>
      <button class="btn" id="annSend">${esc(t('ai.send'))}</button></div>
    <h2 class="sec">📊 Mandi price add</h2>
    <div class="card">
      <label class="f">Commodity<input id="mCommodity"></label>
      <label class="f">Market<input id="mMarket"></label>
      <label class="f">Min / Max / Modal ₹<input id="mPrices" placeholder="1400,2100,1800"></label>
      <button class="btn" id="mSend">${esc(t('common.save'))}</button></div>
    <h2 class="sec">⚠️ Complaints (${s.complaintsOpen} open)</h2>
    ${complaints.complaints.map(c => `<article class="card"><b>${esc(c.subject)}</b> · ${esc(c.status)}<p>${esc(c.message)}</p></article>`).join('') || emptyState('✅', 'No complaints')}`;
  document.querySelectorAll('[data-shop]').forEach(b => b.onclick = async () => {
    await api(`/api/admin/shops/${b.dataset.id}/approval`, { method: 'PUT', body: { status: b.dataset.shop } }); router();
  });
  document.querySelectorAll('[data-user]').forEach(b => b.onclick = async () => {
    await api('/api/admin/users/' + b.dataset.user, { method: 'PUT', body: { status: b.dataset.status } }); router();
  });
  $('#annSend').onclick = async () => { await api('/api/admin/announcements', { method: 'POST', body: { message: $('#annMsg').value, audience: 'all' } }); toast('✅'); };
  $('#mSend').onclick = async () => {
    const [min, max, modal] = $('#mPrices').value.split(',').map(Number);
    try {
      await api('/api/admin/mandi', { method: 'POST', body: { commodity: $('#mCommodity').value, market: $('#mMarket').value, minPrice: min, maxPrice: max, modalPrice: modal } });
      toast('✅');
    } catch (e) { toast(e.message); }
  };
}

/* ---------------- router ---------------- */
async function router() {
  renderNav(); renderCartBar();
  const hash = location.hash || '#/home';
  const [path, qs] = hash.slice(2).split('?');
  const params = new URLSearchParams(qs || '');
  const app = $('#app');
  window.scrollTo(0, 0);
  try {
    if (path === 'home' || path === '') await screenHome(app);
    else if (path === 'shop') await screenShop(app, params);
    else if (path === 'cart') screenCart(app);
    else if (path === 'checkout') screenCheckout(app);
    else if (path === 'orders') await screenOrders(app);
    else if (path === 'ai') screenAI(app);
    else if (path === 'weather') await screenWeather(app);
    else if (path === 'mandi') await screenMandi(app);
    else if (path === 'schemes') await screenSchemes(app);
    else if (path === 'labour') await screenLabour(app);
    else if (path === 'help') screenHelp(app);
    else if (path === 'auth') screenAuth(app, params);
    else if (path === 'dashboard') await screenDashboard(app);
    else await screenHome(app);
  } catch (e) { app.innerHTML = emptyState('📶', e.message); }
  renderNav(); renderCartBar();
}
async function init() {
  try { config = await api('/api/config'); } catch (_) {}
  if (!lang) {
    $('#langPicker').classList.remove('hidden');
    document.querySelectorAll('.lang-btn').forEach(b => b.onclick = () => {
      lang = b.dataset.lang; localStorage.setItem('agrinex_lang', lang);
      document.documentElement.lang = lang;
      $('#langPicker').classList.add('hidden'); router();
    });
    lang = 'mr';
  }
  document.documentElement.lang = lang;
  $('#langPill').onclick = () => {
    const order = ['mr', 'hi', 'en'];
    lang = order[(order.indexOf(lang) + 1) % 3];
    localStorage.setItem('agrinex_lang', lang);
    document.documentElement.lang = lang;
    router();
  };
  $('#authBtn').onclick = () => location.hash = user ? (user.role === 'farmer' ? '#/orders' : '#/dashboard') : '#/auth';
  if (STATIC_DEMO) {
    const bar = $('#announceBar');
    bar.textContent = '🧪 ' + (DEMO_MSG[lang] || DEMO_MSG.en);
    bar.classList.remove('hidden');
  }
  try {
    const { announcements } = token ? await api('/api/announcements') : { announcements: [] };
    if (announcements.length) {
      const bar = $('#announceBar');
      bar.textContent = '📢 ' + announcements[0].message;
      bar.classList.remove('hidden');
    }
  } catch (_) {}
  window.addEventListener('hashchange', router);
  router();
}
init();

if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
