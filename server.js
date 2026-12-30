'use strict';
/* AgriNex v2 — fresh build (30 Dec 2026).
   Farmer marketplace: nearby shops, delivery OTP, labour, mandi, weather,
   schemes, AI farmer bot (Gemini, guardrailed), FamApp-Gateway UPI + COD +
   demo payment. Reused from v1 zip: 507-product master catalogue, product
   images, green branding, feature set. Everything else rewritten.
   Security fixes vs v1: no hardcoded bootstrap/JWT secret, OAuth cannot
   self-select admin, server-priced orders, strict order state machine,
   wallet credit once via ledger, OTP/PII minimisation, atomic DB writes,
   rate limits, XSS escaping in frontend, no Razorpay, no card collection. */
require('dotenv').config();
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const store = require('./lib/store');
const payments = require('./lib/payments');
const ai = require('./lib/ai');
const { seedIfEmpty } = require('./lib/seed');

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'");
  next();
});
app.use(express.json({ limit: '6mb' }));

/* ---------- JWT secret: env, else persistent generated file (never hardcoded) ---------- */
function jwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const f = path.join(__dirname, 'data', '.jwt-secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch (_) {}
  const s = crypto.randomBytes(48).toString('hex');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, s, { mode: 0o600 });
  console.warn('[auth] Generated local JWT secret at data/.jwt-secret (set JWT_SECRET env in production).');
  return s;
}
const SECRET = jwtSecret();
const ROLES = ['farmer', 'shopkeeper', 'delivery', 'labour', 'admin'];
const tokenFor = u => jwt.sign({ id: u.id, role: u.role, name: u.name, tv: u.tokenVersion || 0 }, SECRET, { expiresIn: '7d' });

/* ---------- tiny rate limiter ---------- */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const b = (buckets.get(key) || []).filter(t => now - t < windowMs);
  b.push(now); buckets.set(key, b);
  return b.length <= max;
}
const limit = (name, max, windowMs) => (req, res, next) =>
  rateLimit(name + ':' + req.ip, max, windowMs) ? next()
    : res.status(429).json({ message: 'Too many attempts. Please wait a little and try again.' });

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  try {
    if (!t) throw new Error();
    const claims = jwt.verify(t, SECRET);
    const user = store.read().users.find(u => u.id === claims.id);
    if (!user) return res.status(401).json({ message: 'Please login again.' });
    if ((claims.tv || 0) !== (user.tokenVersion || 0)) return res.status(401).json({ message: 'Please login again.' });
    if (user.status === 'blocked') return res.status(403).json({ message: 'This account is blocked. Contact AgriNex support.' });
    if (String(user.status || '').startsWith('pending')) return res.status(403).json({ message: 'Your account is awaiting admin approval.' });
    req.user = { id: user.id, role: user.role, name: user.name }; // role from DB, never stale claim
    next();
  } catch (_) { res.status(401).json({ message: 'Please login again.' }); }
}
const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'You do not have access to this.' });

app.post('/api/auth/logout', auth, (req, res) => { store.mutate(d => { const u = d.users.find(x => x.id === req.user.id); if (u) u.tokenVersion = (u.tokenVersion || 0) + 1; }); res.json({ message: 'Logged out.' }); });
const publicUser = u => ({
  id: u.id, name: u.name, email: u.email, mobile: u.mobile, role: u.role,
  village: u.village, address: u.address || '', shopId: u.shopId || null,
  latitude: u.latitude, longitude: u.longitude, demo: Boolean(u.demo)
});
const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const isMobile = v => /^[6-9]\d{9}$/.test(String(v || ''));
const isEmail = v => /^\S+@\S+\.\S+$/.test(String(v || ''));
function haversineKm(a, b, c, d) {
  if (![a, b, c, d].every(Number.isFinite)) return null;
  const R = 6371, rad = x => x * Math.PI / 180;
  const h = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/* ================= health / config ================= */
app.get('/api/health', (req, res) => res.json({ ok: true, service: 'AgriNex', version: 2 }));
app.get('/api/config', (req, res) => res.json({
  paymentModes: payments.modes(),
  demoAccounts: process.env.NODE_ENV !== 'production' && store.read().users.some(u=>u.demo),
  aiMode: process.env.GEMINI_API_KEY ? 'ai' : 'demo',
  deliveryCharge: 100, handlingCharge: 50,
  supportPhone: process.env.SUPPORT_PHONE || '',
  whatsapp: process.env.SUPPORT_WHATSAPP || ''
}));

/* ================= auth ================= */
app.post('/api/auth/signup', limit('signup', 20, 3600e3), async (req, res) => {
  try {
    const name = clean(req.body.name, 80), mobile = clean(req.body.mobile, 10),
      email = clean(req.body.email, 120).toLowerCase(), village = clean(req.body.village, 80),
      password = String(req.body.password || ''), role = clean(req.body.role, 20).toLowerCase();
    if (!ROLES.includes(role) || role === 'admin') return res.status(400).json({ message: 'Please select a valid role.' });
    if (!name || !village) return res.status(400).json({ message: 'Please fill name and village.' });
    if (!isMobile(mobile)) return res.status(400).json({ message: 'Mobile number must be 10 digits.' });
    if (!isEmail(email)) return res.status(400).json({ message: 'Please enter a valid email.' });
    if (password.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters.' });
    const db = store.read();
    if (db.users.some(u => u.email === email || u.mobile === mobile))
      return res.status(409).json({ message: 'This email or mobile is already registered. Please login.' });
    const lat = Number(req.body.latitude), lon = Number(req.body.longitude);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    const user = {
      id: crypto.randomUUID(), name, mobile, email, village, role,
      passwordHash: await bcrypt.hash(password, 12),
      status: role === 'delivery' ? 'pending_delivery_approval' : 'active',
      createdAt: new Date().toISOString(),
      ...(hasCoords ? { latitude: lat, longitude: lon } : {})
    };
    store.mutate(d => {
      d.users.push(user);
      if (role === 'shopkeeper') {
        const shop = {
          id: 'shop-' + crypto.randomUUID(), ownerUserId: user.id,
          name: clean(req.body.shopName, 100) || (name + ' Agro Shop'),
          ownerName: clean(req.body.shopOwnerName, 80) || name,
          village, location: village, phone: mobile,
          latitude: hasCoords ? lat : undefined, longitude: hasCoords ? lon : undefined,
          approvalStatus: 'pending', isOpen: true, rating: null, createdAt: user.createdAt
        };
        user.shopId = shop.id; d.shops.push(shop);
      }
      if (role === 'delivery') d.deliveryBoys.push({
        id: user.id, name, mobile, village, online: false, approvalStatus: 'pending',
        vehicle: clean(req.body.vehicle, 40), rating: null, totalDeliveries: 0, createdAt: user.createdAt
      });
    });
    store.flush();
    if (role === 'delivery') return res.status(201).json({ pendingApproval: true, message: 'Registration submitted. Admin approval is required before you can log in.' });
    res.status(201).json({
      message: role === 'shopkeeper' ? 'Account created. Your shop will be visible after admin approval.' : 'Account created successfully.',
      token: tokenFor(user), user: publicUser(user)
    });
  } catch (e) { console.error(e); res.status(500).json({ message: 'Could not create account.' }); }
});
app.post('/api/auth/login', limit('login', 30, 900e3), async (req, res) => {
  try {
    const email = clean(req.body.email, 120).toLowerCase(), password = String(req.body.password || '');
    const user = store.read().users.find(u => u.email === email);
    if (!user || !(await bcrypt.compare(password, user.passwordHash || '')))
      return res.status(401).json({ message: 'Incorrect email or password.' });
    if (user.status === 'blocked') return res.status(403).json({ message: 'This account is blocked. Contact AgriNex support.' });
    if (String(user.status || '').startsWith('pending')) return res.status(403).json({ message: 'Your account is awaiting admin approval.' });
    res.json({ message: 'Login successful.', token: tokenFor(user), user: publicUser(user) });
  } catch (e) { console.error(e); res.status(500).json({ message: 'Login failed.' }); }
});
/* First admin: only via ADMIN_BOOTSTRAP_KEY env, one-time. No hardcoded code. */
app.post('/api/setup/bootstrap-admin', limit('bootstrap', 5, 3600e3), async (req, res) => {
  const key = process.env.ADMIN_BOOTSTRAP_KEY;
  if (!key) return res.status(403).json({ message: 'Admin bootstrap is not enabled. Set ADMIN_BOOTSTRAP_KEY in .env.' });
  if (String(req.body.bootstrapKey || '') !== key) return res.status(403).json({ message: 'Invalid setup key.' });
  const db = store.read();
  if (db.users.some(u => u.role === 'admin')) return res.status(409).json({ message: 'An admin account already exists.' });
  const name = clean(req.body.name, 80), email = clean(req.body.email, 120).toLowerCase(), password = String(req.body.password || '');
  if (!name || !isEmail(email) || password.length < 12)
    return res.status(400).json({ message: 'Enter name, valid email and a password of at least 12 characters.' });
  const user = { id: crypto.randomUUID(), name, email, mobile: '', village: 'Admin', role: 'admin', status: 'active', passwordHash: await bcrypt.hash(password, 12), createdAt: new Date().toISOString() };
  store.mutate(d => { d.users.push(user); store.audit(d, user.id, 'ADMIN_BOOTSTRAP', user.id, 'First admin created'); });
  store.flush();
  res.status(201).json({ message: 'Admin created. Remove ADMIN_BOOTSTRAP_KEY from .env now.', token: tokenFor(user), user: publicUser(user) });
});
app.get('/api/me', auth, (req, res) => {
  const u = store.read().users.find(x => x.id === req.user.id);
  res.json({ user: publicUser(u) });
});
app.put('/api/me', auth, async (req, res) => {
  const body = req.body || {};
  let error = null;
  const user = store.mutate(d => {
    const u = d.users.find(x => x.id === req.user.id);
    if (body.name !== undefined && clean(body.name, 80)) u.name = clean(body.name, 80);
    if (body.village !== undefined && clean(body.village, 80)) u.village = clean(body.village, 80);
    if (body.address !== undefined) u.address = clean(body.address, 300);
    if (body.mobile !== undefined) {
      const m = clean(body.mobile, 10);
      if (!isMobile(m)) { error = 'Mobile number must be 10 digits.'; return u; }
      if (d.users.some(x => x.id !== u.id && x.mobile === m)) { error = 'That mobile is already registered.'; return u; }
      u.mobile = m;
    }
    if (body.latitude !== undefined && body.longitude !== undefined) {
      const lat = Number(body.latitude), lon = Number(body.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) { u.latitude = lat; u.longitude = lon; }
    }
    return u;
  });
  if (error) return res.status(400).json({ message: error });
  if (body.newPassword) {
    if (String(body.newPassword).length < 8) return res.status(400).json({ message: 'New password must be at least 8 characters.' });
    if (!(await bcrypt.compare(String(body.currentPassword || ''), user.passwordHash)))
      return res.status(400).json({ message: 'Current password is incorrect.' });
    const hash = await bcrypt.hash(String(body.newPassword), 12);
    store.mutate(d => { d.users.find(x => x.id === req.user.id).passwordHash = hash; });
  }
  store.flush();
  res.json({ message: 'Saved.', user: publicUser(store.read().users.find(x => x.id === req.user.id)) });
});
/* Account deletion (checklist #34) */
app.delete('/api/me', auth, async (req, res) => {
  const u = store.read().users.find(x => x.id === req.user.id);
  if (!(await bcrypt.compare(String(req.body?.password || ''), u.passwordHash || '')))
    return res.status(400).json({ message: 'Enter your password to delete the account.' });
  store.mutate(d => {
    d.users = d.users.filter(x => x.id !== u.id);
    d.shops.forEach(s => { if (s.ownerUserId === u.id) { s.approvalStatus = 'rejected'; s.isOpen = false; } });
    store.audit(d, u.id, 'ACCOUNT_DELETED', u.id, u.role);
  });
  store.flush();
  res.json({ message: 'Account deleted.' });
});

/* ================= public catalogue ================= */
function publicShops(db, lat, lon) {
  return db.shops.filter(s => s.approvalStatus === 'approved').map(s => ({
    id: s.id, name: s.name, ownerName: s.ownerName, village: s.village, location: s.location,
    phone: s.phone, isOpen: s.isOpen !== false, rating: s.rating, photo: s.photo || '',
    distanceKm: haversineKm(lat, lon, s.latitude, s.longitude),
    productCount: db.products.filter(p => p.shopId === s.id).length
  })).sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
}
app.get('/api/public/shops', (req, res) => {
  const db = store.read();
  res.json({ shops: publicShops(db, Number(req.query.lat), Number(req.query.lon)) });
});
app.get('/api/public/products', (req, res) => {
  const db = store.read();
  const q = clean(req.query.q, 80).toLowerCase(), cat = clean(req.query.category, 40),
    shopId = clean(req.query.shopId, 80);
  const approved = new Set(db.shops.filter(s => s.approvalStatus === 'approved').map(s => s.id));
  let rows = db.products.filter(p => approved.has(p.shopId));
  if (shopId) rows = rows.filter(p => p.shopId === shopId);
  if (cat) rows = rows.filter(p => p.category === cat);
  if (q) rows = rows.filter(p => [p.name, p.brand, p.category, p.composition, p.crops].join(' ').toLowerCase().includes(q));
  const shopName = id => db.shops.find(s => s.id === id)?.name || '';
  res.json({
    products: rows.slice(0, 200).map(p => ({ id:p.id, shopId:p.shopId, shopName: shopName(p.shopId), name:p.name, brand:p.brand, category:p.category, composition:p.composition, crops:p.crops, pack:p.pack, packSize:p.packSize, price:p.price, mrp:p.mrp, stock:p.stock, image:p.image, unit:p.unit })),
    categories: [...new Set(db.products.filter(p => approved.has(p.shopId)).map(p => p.category))]
  });
});
/* Smart search across master catalogue (507) — labelled search, not AI */
let masterCache = null;
function masterProducts() {
  if (!masterCache) masterCache = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'farm-products.json'), 'utf8')).products;
  return masterCache;
}
app.get('/api/public/catalogue-search', (req, res) => {
  const q = clean(req.query.q, 80).toLowerCase();
  if (!q) return res.json({ products: [] });
  const rows = masterProducts().filter(p =>
    [p.name, p.brand, p.category, p.composition, p.crops].join(' ').toLowerCase().includes(q)).slice(0, 30);
  res.json({ products: rows, note: 'Master catalogue reference prices — buy from a nearby shop listing.' });
});

/* ================= orders ================= */
const DELIVERY_CHARGE = 100, HANDLING_CHARGE = 50;
function orderForFarmer(db, o) {
  const dp = db.deliveryBoys.find(x => x.id === o.deliveryBoyId);
  return {
    ...o, otp: o.status === 'out_for_delivery' ? o.otp : undefined,
    deliveryBoy: dp ? { name: dp.name, mobile: dp.mobile, vehicle: dp.vehicle || '' } : null,
    deliveryBoyLocation: dp && Number.isFinite(dp.latitude) ? { latitude: dp.latitude, longitude: dp.longitude, updatedAt: dp.locationUpdatedAt } : null
  };
}
app.post('/api/orders', auth, requireRole('farmer'), limit('order', 30, 3600e3), async (req, res) => {
  try {
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    if (!items.length || items.length > 50) return res.status(400).json({ message: 'Cart is empty.' });
    const mode = ['cod', 'demo', 'famapp'].includes(req.body.paymentMode) ? req.body.paymentMode : 'cod';
    const idem = clean(req.body.idempotencyKey, 80);
    const db = store.read();
    if (idem) {
      const existing = db.orders.find(o => o.farmerId === req.user.id && o.idempotencyKey === idem);
      if (existing) return res.json({ message: 'Order already placed.', order: orderForFarmer(db, existing), duplicate: true });
    }
    // Server-priced: never trust client price/name/qty beyond id+qty.
    let shopId = null; const lines = []; let subtotalPaise = 0;
    const merged = {}; for (const it of items) { const k = String(it.id); merged[k] = (merged[k] || 0) + Number(it.qty); }
    for (const it of Object.entries(merged).map(([id, qty]) => ({ id, qty }))) {
      const qty = Number(it.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 100) return res.status(400).json({ message: 'Invalid quantity.' });
      const p = db.products.find(x => x.id === String(it.id));
      if (!p) return res.status(400).json({ message: 'A product in your cart is no longer available.' });
      const shop = db.shops.find(s => s.id === p.shopId);
      if (!shop || shop.approvalStatus !== 'approved') return res.status(409).json({ message: 'This shop is not accepting orders.' });
      if (shop.isOpen === false) return res.status(409).json({ message: shop.name + ' is closed right now.' });
      if (shopId && shopId !== p.shopId) return res.status(400).json({ message: 'Please order from one shop at a time.' });
      shopId = p.shopId;
      if ((p.stock ?? 0) < qty) return res.status(409).json({ message: p.name + ' — only ' + (p.stock ?? 0) + ' left in stock.' });
      const pricePaise = Math.round(Number(p.price) * 100);
      subtotalPaise += pricePaise * qty;
      lines.push({ productId: p.id, name: p.name, pack: p.pack, price: p.price, pricePaise, qty, shopId: p.shopId });
    }
    const totalPaise = subtotalPaise + (DELIVERY_CHARGE + HANDLING_CHARGE) * 100;
    const farmer = db.users.find(u => u.id === req.user.id);
    const order = {
      id: 'ORD-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase(),
      farmerId: req.user.id, farmerName: farmer.name, farmerMobile: farmer.mobile,
      village: clean(req.body.village, 80) || farmer.village,
      address: clean(req.body.address, 300) || farmer.address || farmer.village,
      shopId, items: lines, subtotalPaise, deliveryCharge: DELIVERY_CHARGE, handlingCharge: HANDLING_CHARGE,
      totalPaise, total: totalPaise / 100,
      paymentMode: mode, paymentStatus: mode === 'cod' ? 'cod' : 'pending',
      status: 'pending_shop', otp: String(crypto.randomInt(100000, 1000000)), otpAttempts: 0,
      idempotencyKey: idem || null, createdAt: new Date().toISOString(),
      history: [{ status: 'pending_shop', at: new Date().toISOString() }]
    };
    let session = null;
    if (mode !== 'cod') session = await payments.createSession({ order, mode });
    store.mutate(d => {
      for (const l of lines) { const p = d.products.find(x => x.id === l.productId); if (p) p.stock = Math.max(0, (p.stock ?? 0) - l.qty); }
      if (session) {
        order.paymentSessionId = session.sessionId;
        order.payablePaise = session.payablePaise;
        order.paymentExpiresAt = session.expiresAt;
        d.payments.push({ id: store.id('pay'), orderId: order.id, mode, sessionId: session.sessionId, amountPaise: session.payablePaise, status: 'pending', demo: Boolean(session.demo), createdAt: order.createdAt });
      }
      d.orders.push(order);
    });
    store.flush();
    res.status(201).json({
      message: 'Order placed.',
      order: orderForFarmer(store.read(), order),
      payment: session ? { mode, sessionId: session.sessionId, payablePaise: session.payablePaise, upiIntent: session.upiIntent, expiresAt: session.expiresAt, demo: Boolean(session.demo) } : { mode: 'cod' }
    });
  } catch (e) { res.status(e.status || 500).json({ message: e.message || 'Could not place order.' }); }
});
app.get('/api/farmer/orders', auth, requireRole('farmer'), (req, res) => {
  const db = store.read();
  res.json({ orders: db.orders.filter(o => o.farmerId === req.user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(o => orderForFarmer(db, o)) });
});
/* Payment status poll (demo confirm + famapp gateway poll), idempotent */
app.post('/api/orders/:id/payment-status', auth, requireRole('farmer'), async (req, res) => {
  const db = store.read();
  const order = db.orders.find(o => o.id === req.params.id && o.farmerId === req.user.id);
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  if (order.paymentStatus === 'paid') return res.json({ status: 'paid', order: orderForFarmer(db, order) });
  if (order.status === 'cancelled') return res.status(409).json({ message: 'This order was cancelled. Payment cannot be taken.' });
  let result = { status: 'pending' };
  if (order.paymentMode === 'demo' && req.body.confirmDemo === true) {
    if (!payments.modes().demo) return res.status(403).json({ message: 'Demo payment disabled.' });
    result = { status: 'paid', utr: 'DEMO-' + order.paymentSessionId };
  } else if (order.paymentMode === 'famapp') {
    result = await payments.sessionStatus(order.paymentSessionId);
  }
  if (result.status === 'paid') {
    store.mutate(d => {
      const o = d.orders.find(x => x.id === order.id);
      if (o.paymentStatus !== 'paid') {
        o.paymentStatus = 'paid'; o.paidAt = new Date().toISOString(); o.utr = result.utr || null;
        const pay = d.payments.find(p => p.sessionId === o.paymentSessionId);
        if (pay) { pay.status = 'paid'; pay.utr = result.utr || null; pay.paidAt = o.paidAt; }
        store.ledgerOnce(d, 'pay:' + o.id, { type: 'payment_received', orderId: o.id, amountPaise: o.payablePaise || o.totalPaise, mode: o.paymentMode });
      }
    });
    store.flush();
  }
  res.json({ status: result.status, order: orderForFarmer(store.read(), store.read().orders.find(o => o.id === order.id)) });
});
const TRANSITIONS = {
  shopkeeper: { accept: ['pending_shop', 'shop_accepted'], ready: ['shop_accepted', 'ready_for_pickup'], reject: ['pending_shop', 'cancelled'] },
  delivery: { accept: ['ready_for_pickup', 'assigned'], pickup: ['assigned', 'picked_up'], out_for_delivery: ['picked_up', 'out_for_delivery'] }
};
function setStatus(o, status) { o.status = status; o.history.push({ status, at: new Date().toISOString() }); }
function restoreStock(d, order) {
  for (const l of order.items) { const p = d.products.find(x => x.id === l.productId); if (p) p.stock = (p.stock ?? 0) + l.qty; }
}
app.put('/api/orders/:id/action', auth, (req, res) => {
  const action = clean(req.body.action, 30);
  let error = null, statusCode = 400;
  const order = store.mutate(d => {
    const o = d.orders.find(x => x.id === req.params.id);
    if (!o) { error = 'Order not found.'; statusCode = 404; return null; }
    const fail = (m, c = 409) => { error = m; statusCode = c; };
    if (req.user.role === 'farmer' && action === 'cancel') {
      if (o.farmerId !== req.user.id) return fail('This is not your order.', 403), o;
      if (!['pending_shop', 'shop_accepted'].includes(o.status)) return fail('This order can no longer be cancelled.'), o;
      setStatus(o, 'cancelled'); restoreStock(d, o);
      if (o.paymentStatus === 'paid') o.refundStatus = 'refund_pending_manual';
      return o;
    }
    if (req.user.role === 'shopkeeper') {
      const shop = d.shops.find(s => s.ownerUserId === req.user.id);
      if (!shop || o.shopId !== shop.id) return fail('This order does not belong to your shop.', 403), o;
      const t = TRANSITIONS.shopkeeper[action];
      if (!t || o.status !== t[0]) return fail('This order cannot be updated with that action.'), o;
      if (action === 'accept' && o.paymentMode !== 'cod' && o.paymentStatus !== 'paid') return fail('Payment not received yet. Wait for farmer payment before accepting.'), o;
      setStatus(o, t[1]);
      if (action === 'reject') { restoreStock(d, o); if (o.paymentStatus === 'paid') o.refundStatus = 'refund_pending_manual'; }
      return o;
    }
    if (req.user.role === 'delivery') {
      const boy = d.deliveryBoys.find(x => x.id === req.user.id);
      if (!boy || boy.approvalStatus !== 'approved') return fail('Delivery account not approved.', 403), o;
      if (action === 'reject') {
        if (o.status !== 'ready_for_pickup' || o.deliveryBoyId) return fail('This order cannot be rejected now.'), o;
        o.deliveryRejects = [...new Set([...(o.deliveryRejects || []), req.user.id])];
        return o;
      }
      if (action === 'delivered') {
        if (o.deliveryBoyId !== req.user.id) return fail('This order is assigned to another delivery partner.', 403), o;
        if (o.status !== 'out_for_delivery') return fail('Order must be Out for Delivery before OTP verification.'), o;
        if (o.otpAttempts >= 5) return fail('OTP attempts limit reached. Contact admin.', 429), o;
        if (String(req.body.otp || '') !== o.otp) { o.otpAttempts++; return fail('Wrong OTP. Ask the farmer for the correct code.', 400), o; }
        setStatus(o, 'delivered'); o.deliveredAt = new Date().toISOString();
        if (o.paymentMode === 'cod') o.paymentStatus = 'cod_collected';
        // Wallet credit exactly once (ledger key), even if action replayed.
        store.ledgerOnce(d, 'delivery-earning:' + o.id, { type: 'delivery_earning', orderId: o.id, userId: req.user.id, amountPaise: o.deliveryCharge * 100 });
        const b = d.deliveryBoys.find(x => x.id === req.user.id);
        if (b) b.totalDeliveries = (b.totalDeliveries || 0) + 1;
        return o;
      }
      const t = TRANSITIONS.delivery[action];
      if (!t) return fail('Invalid delivery action.', 400), o;
      if (action === 'accept') {
        if (o.status !== 'ready_for_pickup') return fail('Order is not ready for pickup yet.'), o;
        if (o.deliveryBoyId && o.deliveryBoyId !== req.user.id) return fail('Order already taken by another delivery partner.'), o;
        o.deliveryBoyId = req.user.id; setStatus(o, 'assigned'); return o;
      }
      if (o.deliveryBoyId !== req.user.id) return fail('This order is assigned to another delivery partner.', 403), o;
      if (o.status !== t[0]) return fail('This order cannot be updated with that action.'), o;
      setStatus(o, t[1]); return o;
    }
    fail('Not allowed.', 403); return o;
  });
  store.flush();
  if (error) return res.status(statusCode).json({ message: error });
  const db = store.read();
  res.json({ message: 'Order updated.', order: req.user.role === 'farmer' ? orderForFarmer(db, order) : { ...order, otp: undefined } });
});
app.post('/api/farmer/orders/:id/rating', auth, requireRole('farmer'), (req, res) => {
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: 'Choose a rating from 1 to 5.' });
  let ok = false;
  store.mutate(d => {
    const o = d.orders.find(x => x.id === req.params.id && x.farmerId === req.user.id && x.status === 'delivered');
    if (o) { o.rating = rating; o.ratingText = clean(req.body.text, 300); ok = true; }
  });
  store.flush();
  res.status(ok ? 200 : 404).json({ message: ok ? 'Thank you for rating.' : 'Delivered order not found.' });
});

/* ================= shopkeeper ================= */
function myShop(db, userId) { return db.shops.find(s => s.ownerUserId === userId); }
app.get('/api/shopkeeper/me', auth, requireRole('shopkeeper'), (req, res) => {
  const db = store.read(); const shop = myShop(db, req.user.id);
  if (!shop) return res.status(404).json({ message: 'Shop not found.' });
  const orders = db.orders.filter(o => o.shopId === shop.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const delivered = orders.filter(o => o.status === 'delivered');
  const subtotal = rows => rows.reduce((n, o) => n + o.subtotalPaise, 0) / 100;
  res.json({
    shop, products: db.products.filter(p => p.shopId === shop.id),
    orders: orders.map(o => ({ ...o, otp: undefined })),
    stats: { totalOrders: orders.length, pending: orders.filter(o => o.status === 'pending_shop').length, deliveredSales: subtotal(delivered), commissionDue: Math.round(subtotal(delivered) * 0.05), lowStock: db.products.filter(p => p.shopId === shop.id && (p.stock ?? 0) <= 5).length }
  });
});
app.put('/api/shopkeeper/shop', auth, requireRole('shopkeeper'), (req, res) => {
  const shop = store.mutate(d => {
    const s = myShop(d, req.user.id); if (!s) return null;
    if (req.body.name !== undefined && clean(req.body.name, 100)) s.name = clean(req.body.name, 100);
    if (req.body.ownerName !== undefined && clean(req.body.ownerName, 80)) s.ownerName = clean(req.body.ownerName, 80);
    if (req.body.location !== undefined) s.location = clean(req.body.location, 200);
    if (req.body.isOpen !== undefined) s.isOpen = Boolean(req.body.isOpen);
    if (req.body.photo !== undefined) {
      const photo = String(req.body.photo || '');
      if (photo && !/^data:image\/(jpeg|png|webp);base64,/.test(photo)) return s;
      if (photo.length > 900000) return s;
      s.photo = photo;
    }
    return s;
  });
  store.flush();
  res.json({ message: 'Shop saved.', shop });
});
app.get('/api/shopkeeper/master-catalogue', auth, requireRole('shopkeeper'), (req, res) => {
  const q = clean(req.query.q, 80).toLowerCase();
  let rows = masterProducts();
  if (q) rows = rows.filter(p => [p.name, p.brand, p.category, p.composition].join(' ').toLowerCase().includes(q));
  res.json({ products: rows.slice(0, 60), total: masterProducts().length });
});
app.post('/api/shopkeeper/products', auth, requireRole('shopkeeper'), (req, res) => {
  const db = store.read(); const shop = myShop(db, req.user.id);
  if (!shop) return res.status(404).json({ message: 'Shop not found.' });
  let product;
  if (req.body.masterId !== undefined && req.body.masterId !== '') {
    const t = masterProducts().find(p => String(p.id) === String(req.body.masterId));
    if (!t) return res.status(404).json({ message: 'Product not found in master catalogue.' });
    if (db.products.some(p => p.shopId === shop.id && String(p.sourceProductId) === String(t.id)))
      return res.status(409).json({ message: 'This product is already in your shop.' });
    const price = req.body.price === undefined || req.body.price === '' ? Number(t.price) : Number(req.body.price);
    if (!Number.isFinite(price) || price < 0 || price > 1000000) return res.status(400).json({ message: 'Enter a valid price.' });
    product = { id: 'sp-' + crypto.randomUUID(), shopId: shop.id, createdBy: req.user.id, sourceProductId: t.id, name: t.name, pack: t.pack, category: t.category, brand: t.brand, price, composition: t.composition, desc: t.desc, crops: t.crops, image: t.image || '', stock: Math.max(0, Math.floor(Number(req.body.stock) || 10)), createdAt: new Date().toISOString() };
  } else {
    const name = clean(req.body.name, 120), price = Number(req.body.price);
    if (!name || !Number.isFinite(price) || price < 0 || price > 1000000) return res.status(400).json({ message: 'Product name and valid price are required.' });
    product = { id: 'sp-' + crypto.randomUUID(), shopId: shop.id, createdBy: req.user.id, name, pack: clean(req.body.pack, 60), category: clean(req.body.category, 40) || 'Pesticides', brand: clean(req.body.brand, 60) || 'Local brand', price, composition: clean(req.body.composition, 200), desc: clean(req.body.desc, 500), crops: clean(req.body.crops, 200), image: '', stock: Math.max(0, Math.floor(Number(req.body.stock) || 0)), createdAt: new Date().toISOString() };
  }
  store.mutate(d => d.products.push(product)); store.flush();
  res.status(201).json({ message: 'Product added to your shop.', product });
});
app.put('/api/shopkeeper/products/:id', auth, requireRole('shopkeeper'), (req, res) => {
  let error = null;
  const product = store.mutate(d => {
    const shop = myShop(d, req.user.id);
    const p = d.products.find(x => x.id === req.params.id && shop && x.shopId === shop.id);
    if (!p) { error = 'Product not found in your shop.'; return null; }
    if (req.body.price !== undefined) { const v = Number(req.body.price); if (!Number.isFinite(v) || v < 0) { error = 'Invalid price.'; return p; } p.price = v; }
    if (req.body.stock !== undefined) { const v = Number(req.body.stock); if (!Number.isInteger(v) || v < 0) { error = 'Stock must be a whole number.'; return p; } p.stock = v; }
    if (req.body.name !== undefined && clean(req.body.name, 120)) p.name = clean(req.body.name, 120);
    p.updatedAt = new Date().toISOString();
    return p;
  });
  store.flush();
  if (error) return res.status(400).json({ message: error });
  res.json({ message: 'Product updated.', product });
});
app.delete('/api/shopkeeper/products/:id', auth, requireRole('shopkeeper'), (req, res) => {
  let removed = false;
  store.mutate(d => {
    const shop = myShop(d, req.user.id);
    const before = d.products.length;
    d.products = d.products.filter(p => !(p.id === req.params.id && shop && p.shopId === shop.id));
    removed = d.products.length !== before;
  });
  store.flush();
  res.status(removed ? 200 : 404).json({ message: removed ? 'Product removed.' : 'Product not found.' });
});

/* ================= delivery ================= */
app.get('/api/delivery/me', auth, requireRole('delivery'), (req, res) => {
  const db = store.read();
  const profile = db.deliveryBoys.find(x => x.id === req.user.id);
  const earnings = db.ledger.filter(l => l.type === 'delivery_earning' && l.userId === req.user.id)
    .reduce((n, l) => n + l.amountPaise, 0) / 100;
  const visible = db.orders.filter(o =>
    !['delivered', 'cancelled'].includes(o.status) &&
    (o.deliveryBoyId === req.user.id || (!o.deliveryBoyId && o.status === 'ready_for_pickup' && !(o.deliveryRejects || []).includes(req.user.id))))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(o => ({ ...o, otp: undefined, farmerMobile: o.deliveryBoyId === req.user.id ? o.farmerMobile : undefined, address: o.deliveryBoyId === req.user.id ? o.address : o.village }));
  res.json({ profile, earnings, orders: visible });
});
app.put('/api/delivery/status', auth, requireRole('delivery'), (req, res) => {
  const profile = store.mutate(d => {
    const p = d.deliveryBoys.find(x => x.id === req.user.id);
    if (p) { p.online = Boolean(req.body.online); p.lastSeenAt = new Date().toISOString();
      const lat = Number(req.body.latitude), lon = Number(req.body.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon)) { p.latitude = lat; p.longitude = lon; p.locationUpdatedAt = p.lastSeenAt; } }
    return p;
  });
  store.flush();
  res.json({ message: profile?.online ? 'You are Online.' : 'You are Offline.', profile });
});

/* ================= labour ================= */
app.get('/api/labour/teams', (req, res) => {
  const db = store.read();
  res.json({ teams: db.labourTeams.filter(t => t.status !== 'hidden').map(t => ({ id:t.id, name:t.name, village:t.village, count:t.count, leaderMobile:t.leaderMobile, rate:t.rate, work:t.work, online:t.online, status:t.status })) });
});
app.put('/api/labour/team', auth, requireRole('labour'), (req, res) => {
  const b = req.body || {};
  const names = String(b.labourNames || '').split(/[,\n]+/).map(x => x.trim()).filter(Boolean);
  const count = Number(b.count), rate = Number(b.rate);
  if (!clean(b.name, 100) || !clean(b.village, 80) || !Number.isInteger(count) || count < 1 || names.length !== count || !isMobile(clean(b.leaderMobile, 10)) || !Number.isFinite(rate) || rate < 0)
    return res.status(400).json({ message: names.length !== count ? `Number of names (${names.length}) must match number of labourers (${count}).` : 'Please fill all labour team details correctly.' });
  const team = store.mutate(d => {
    let t = d.labourTeams.find(x => x.ownerUserId === req.user.id);
    const data = { ownerUserId: req.user.id, name: clean(b.name, 100), village: clean(b.village, 80), count, labourNames: names.join(', '), leaderMobile: clean(b.leaderMobile, 10), rate, work: clean(b.work, 200) || 'Farm labour', online: b.online !== false, status: b.online === false ? 'offline' : 'online', updatedAt: new Date().toISOString() };
    if (t) Object.assign(t, data); else { t = { id: crypto.randomUUID(), ...data }; d.labourTeams.push(t); }
    return t;
  });
  store.flush();
  res.json({ message: 'Labour team saved.', team });
});
app.post('/api/labour/requests', auth, requireRole('farmer'), (req, res) => {
  const db = store.read();
  const team = db.labourTeams.find(t => t.id === String(req.body.teamId || ''));
  if (!team) return res.status(404).json({ message: 'Labour team not found.' });
  if (team.status === 'offline') return res.status(409).json({ message: 'This team is currently offline.' });
  const farmer = db.users.find(u => u.id === req.user.id);
  const request = store.mutate(d => {
    const existing = d.labourRequests.find(r => r.teamId === team.id && r.farmerId === req.user.id && r.status === 'pending');
    if (existing) return existing;
    const r = { id: crypto.randomUUID(), teamId: team.id, teamName: team.name, labourOwnerUserId: team.ownerUserId, farmerId: req.user.id, farmerName: farmer.name, farmerMobile: farmer.mobile, farmerVillage: farmer.village, work: clean(req.body.work, 200), date: clean(req.body.date, 20), status: 'pending', createdAt: new Date().toISOString() };
    d.labourRequests.push(r); return r;
  });
  store.flush();
  res.status(201).json({ message: 'Request sent to labour team.', request });
});
app.get('/api/labour/requests', auth, requireRole('labour'), (req, res) => {
  const db = store.read();
  res.json({ requests: db.labourRequests.filter(r => r.labourOwnerUserId === req.user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
});
app.put('/api/labour/requests/:id', auth, requireRole('labour'), (req, res) => {
  const status = ['accepted', 'rejected', 'completed'].includes(req.body.status) ? req.body.status : null;
  if (!status) return res.status(400).json({ message: 'Invalid status.' });
  let found = false;
  store.mutate(d => { const r = d.labourRequests.find(x => x.id === req.params.id && x.labourOwnerUserId === req.user.id); if (r) { r.status = status; r.updatedAt = new Date().toISOString(); found = true; } });
  store.flush();
  res.status(found ? 200 : 404).json({ message: found ? 'Request updated.' : 'Request not found.' });
});

/* ================= mandi / weather / schemes ================= */
app.get('/api/mandi', async (req, res) => {
  const db = store.read();
  let rows = db.mandiPrices.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  let source = rows.some(r => r.demo) ? 'sample-demo' : 'admin-entered';
  // Live Agmarknet via data.gov.in when a free key is configured.
  if (process.env.DATA_GOV_API_KEY) {
    try {
      const url = 'https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?api-key=' +
        encodeURIComponent(process.env.DATA_GOV_API_KEY) + '&format=json&limit=50&filters[state]=Maharashtra&filters[district]=Nashik';
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
      const data = await r.json();
      if (Array.isArray(data.records) && data.records.length) {
        rows = data.records.map(x => ({
          commodity: x.commodity, market: x.market, minPrice: Number(x.min_price),
          maxPrice: Number(x.max_price), modalPrice: Number(x.modal_price),
          unit: '₹/quintal', date: x.arrival_date, source: 'Agmarknet (data.gov.in)'
        }));
        source = 'Agmarknet (data.gov.in)';
      }
    } catch (e) { console.error('[mandi]', e.message); }
  }
  res.json({ prices: rows.slice(0, 60), source, note: 'Mandi prices are daily reported rates, not live. Always confirm before selling.' });
});
const weatherCache = new Map();
app.get('/api/weather', async (req, res) => {
  const lat = Number(req.query.lat) || 20.1652, lon = Number(req.query.lon) || 73.9871;
  const key = lat.toFixed(2) + ',' + lon.toFixed(2);
  const hit = weatherCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return res.json(hit.data);
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&hourly=precipitation_probability,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=5`;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const data = await r.json();
    if (!data.current) throw new Error('weather unavailable');
    const out = { current: data.current, daily: data.daily, source: 'Open-Meteo', fetchedAt: new Date().toISOString() };
    weatherCache.set(key, { at: Date.now(), data: out });
    res.json(out);
  } catch (e) { res.status(502).json({ message: 'Weather could not be loaded. Check internet and try again.' }); }
});
app.get('/api/schemes', (req, res) => res.json({ schemes: store.read().schemes }));

/* ================= AI farmer bot ================= */
app.post('/api/ai/chat', limit('ai', 60, 3600e3), async (req, res) => {
  const text = clean(req.body.message, 2000);
  const lang = ['en', 'hi', 'mr'].includes(req.body.lang) ? req.body.lang : 'mr';
  let imageBase64 = null, imageMime = null;
  if (req.body.image) {
    const m = String(req.body.image).match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return res.status(400).json({ message: 'Please upload a valid JPG/PNG photo.' });
    if (m[2].length > 4_500_000) return res.status(413).json({ message: 'Photo is too large. Please send a smaller photo.' });
    imageMime = 'image/' + (m[1] === 'jpg' ? 'jpeg' : m[1]);
    imageBase64 = m[2];
  }
  if (!text && !imageBase64) return res.status(400).json({ message: 'Please write your farming problem or send a crop photo.' });
  const out = await ai.chat({ text, lang, imageBase64, imageMime });
  res.json(out);
});

/* ================= announcements / complaints ================= */
app.get('/api/announcements', auth, (req, res) => {
  const db = store.read();
  res.json({ announcements: db.announcements.filter(n => n.audience === 'all' || n.audience === req.user.role).slice(0, 20) });
});
app.post('/api/complaints', auth, (req, res) => {
  const subject = clean(req.body.subject, 150), message = clean(req.body.message, 1000);
  if (!subject || !message) return res.status(400).json({ message: 'Please write subject and message.' });
  store.mutate(d => d.complaints.push({ id: crypto.randomUUID(), userId: req.user.id, role: req.user.role, subject, message, status: 'open', createdAt: new Date().toISOString() }));
  store.flush();
  res.status(201).json({ message: 'Complaint sent. AgriNex team will check it.' });
});

/* ================= admin ================= */
const admin = [auth, requireRole('admin')];
app.get('/api/admin/overview', ...admin, (req, res) => {
  const db = store.read();
  const delivered = db.orders.filter(o => o.status === 'delivered');
  res.json({
    stats: {
      farmers: db.users.filter(u => u.role === 'farmer').length,
      shopkeepers: db.users.filter(u => u.role === 'shopkeeper').length,
      delivery: db.users.filter(u => u.role === 'delivery').length,
      labour: db.users.filter(u => u.role === 'labour').length,
      shops: db.shops.length, pendingShops: db.shops.filter(s => s.approvalStatus === 'pending').length,
      orders: db.orders.length, pendingOrders: db.orders.filter(o => !['delivered', 'cancelled'].includes(o.status)).length,
      deliveredSales: delivered.reduce((n, o) => n + o.subtotalPaise, 0) / 100,
      commissionDue: Math.round(delivered.reduce((n, o) => n + o.subtotalPaise, 0) / 100 * 0.05),
      refundsPending: db.orders.filter(o => o.refundStatus === 'refund_pending_manual').length,
      complaintsOpen: db.complaints.filter(c => c.status === 'open').length
    },
    recentAudit: db.auditLogs.slice(0, 10)
  });
});
app.get('/api/admin/users', ...admin, (req, res) =>
  res.json({ users: store.read().users.map(u => ({ ...publicUser(u), status: u.status || 'active', createdAt: u.createdAt })) }));
app.put('/api/admin/users/:id', ...admin, (req, res) => {
  const status = clean(req.body.status, 40);
  if (!['active', 'blocked'].includes(status)) return res.status(400).json({ message: 'Invalid status.' });
  let error = null;
  store.mutate(d => {
    const u = d.users.find(x => x.id === req.params.id);
    if (!u) { error = 'User not found.'; return; }
    if (u.role === 'admin' && status === 'blocked') { error = 'Admin accounts cannot be blocked.'; return; }
    u.status = status;
    const boy = d.deliveryBoys.find(x => x.id === u.id);
    if (boy && status === 'active') boy.approvalStatus = 'approved';
    store.audit(d, req.user.id, 'USER_' + status.toUpperCase(), u.id, u.email);
  });
  store.flush();
  res.status(error ? 400 : 200).json({ message: error || 'User updated.' });
});
app.get('/api/admin/shops', ...admin, (req, res) => res.json({ shops: store.read().shops }));
app.put('/api/admin/shops/:id/approval', ...admin, (req, res) => {
  const status = clean(req.body.status, 20);
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ message: 'Choose approve or reject.' });
  let found = false;
  store.mutate(d => {
    const s = d.shops.find(x => x.id === req.params.id);
    if (s) { s.approvalStatus = status; found = true; store.audit(d, req.user.id, 'SHOP_' + status.toUpperCase(), s.id, s.name); }
  });
  store.flush();
  res.status(found ? 200 : 404).json({ message: found ? 'Shop ' + status + '.' : 'Shop not found.' });
});
app.get('/api/admin/orders', ...admin, (req, res) =>
  res.json({ orders: store.read().orders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(o => ({ ...o, otp: undefined })) }));
app.post('/api/admin/announcements', ...admin, (req, res) => {
  const message = clean(req.body.message, 500);
  const audience = ['all', ...ROLES].includes(req.body.audience) ? req.body.audience : 'all';
  if (!message) return res.status(400).json({ message: 'Write the announcement.' });
  store.mutate(d => { d.announcements.unshift({ id: crypto.randomUUID(), message, audience, createdAt: new Date().toISOString() }); store.audit(d, req.user.id, 'ANNOUNCEMENT', audience, message.slice(0, 80)); });
  store.flush();
  res.status(201).json({ message: 'Announcement sent.' });
});
app.get('/api/admin/complaints', ...admin, (req, res) => res.json({ complaints: store.read().complaints }));
app.put('/api/admin/complaints/:id', ...admin, (req, res) => {
  const status = ['open', 'in_progress', 'resolved', 'rejected'].includes(req.body.status) ? req.body.status : null;
  if (!status) return res.status(400).json({ message: 'Invalid status.' });
  let found = false;
  store.mutate(d => { const c = d.complaints.find(x => x.id === req.params.id); if (c) { c.status = status; found = true; } });
  store.flush();
  res.status(found ? 200 : 404).json({ message: found ? 'Complaint updated.' : 'Not found.' });
});
app.post('/api/admin/mandi', ...admin, (req, res) => {
  const row = {
    id: crypto.randomUUID(), commodity: clean(req.body.commodity, 80), market: clean(req.body.market, 80),
    minPrice: Number(req.body.minPrice), maxPrice: Number(req.body.maxPrice), modalPrice: Number(req.body.modalPrice),
    unit: '₹/quintal', date: clean(req.body.date, 20) || new Date().toISOString().slice(0, 10), source: 'admin-entered'
  };
  if (!row.commodity || !row.market || ![row.minPrice, row.maxPrice, row.modalPrice].every(Number.isFinite))
    return res.status(400).json({ message: 'Fill commodity, market and all prices.' });
  store.mutate(d => { d.mandiPrices = d.mandiPrices.filter(r => !r.demo); d.mandiPrices.unshift(row); });
  store.flush();
  res.status(201).json({ message: 'Mandi price saved.', row });
});
app.get('/api/admin/audit', ...admin, (req, res) => res.json({ logs: store.read().auditLogs.slice(0, 200) }));

/* ================= static + SPA fallback ================= */
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', index: 'index.html' }));
app.use((req, res) => {
  if (req.method === 'GET' && !req.path.startsWith('/api/'))
    return res.sendFile(path.join(__dirname, 'public', 'index.html'));
  res.status(404).json({ message: 'Not found.' });
});
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ message: 'Something went wrong. Please try again.' }); });

async function start() {
  await seedIfEmpty(store);
  const port = Number(process.env.PORT || 5000);
  app.listen(port, () => console.log(`AgriNex v2 running at http://localhost:${port}`));
}
if (require.main === module) start();
module.exports = app;
