// AgriNex Worker entry (adapter layer). Original AgriNex code/assets unchanged.
import store from './store-d1.js';
import jwt from './jwt-shim.js';
import QRCode from './qr/index.js';
import QRErrorCorrectLevel from './qr/QRErrorCorrectLevel.js';
import { CLIENT_JS } from './client-enhancements.js';

const ENV_KEYS = [
  'NODE_ENV', 'SEED_DEMO', 'ALLOW_DEMO_PAYMENT', 'JWT_SECRET',
  'ADMIN_BOOTSTRAP_KEY', 'GEMINI_API_KEY', 'GEMINI_MODEL',
  'DATA_GOV_API_KEY', 'SUPPORT_PHONE', 'SUPPORT_WHATSAPP', 'AGRINEX_UPI_ID'
  // FAMAPP_GATEWAY_* deliberately never set: direct UPI + manual verification only.
];
let app = null;
let seedIfEmpty = null;

async function init(env) {
  for (const k of ENV_KEYS) {
    if (env[k] !== undefined) process.env[k] = String(env[k]);
    else delete process.env[k];
  }
  if (!app) {
    app = (await import('../../AgriNex/server.js')).default;
    seedIfEmpty = (await import('../../AgriNex/lib/seed.js')).seedIfEmpty;
  }
}
const safeOrder = o => o ? { ...o, otp: o.status === 'out_for_delivery' ? o.otp : undefined } : o;
function jsonResponse(data, status = 200) {
  return Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
}
function authUser(request) {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || !process.env.JWT_SECRET) return null;
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    const user = store.read().users.find(u => u.id === claims.id);
    if (!user || (claims.tv || 0) !== (user.tokenVersion || 0)) return null;
    if (user.status === 'blocked' || String(user.status || '').startsWith('pending')) return null;
    return user;
  } catch (_) { return null; }
}
const cleanUtr = v => String(v || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 22);
const validUtr = utr => /^[A-Z0-9][A-Z0-9-]{5,21}$/.test(utr);
function utrUsedElsewhere(utr, orderId) {
  const db = store.read();
  return db.orders.some(o => o.id !== orderId && (o.utr === utr || o.customerUtr === utr)) ||
    db.payments.some(p => p.orderId !== orderId && (p.utr === utr || p.customerUtr === utr));
}
function submitUtr(order, utr) {
  if (!validUtr(utr)) return { status: 400, body: { message: 'Enter a valid UTR/reference number (6-22 letters or numbers).' } };
  if (order.paymentStatus === 'paid') return { status: 200, body: { status: 'paid', message: 'Payment already verified.', order } };
  if (order.status === 'cancelled') return { status: 409, body: { message: 'This order was cancelled. Payment cannot be taken.' } };
  if (!['upi', 'famapp'].includes(order.paymentMode)) return { status: 400, body: { message: 'This order is not a UPI payment order.' } };
  if (utrUsedElsewhere(utr, order.id)) return { status: 409, body: { message: 'This UTR/reference number is already used for another order.' } };
  const now = new Date().toISOString();
  store.mutate(d => {
    const o = d.orders.find(x => x.id === order.id);
    o.paymentMode = 'upi'; o.paymentStatus = 'pending_verification';
    o.customerUtr = utr; o.utrSubmittedAt = now;
    const pay = d.payments.find(p => p.orderId === o.id);
    if (pay) { pay.mode = 'upi'; pay.status = 'pending_verification'; pay.customerUtr = utr; pay.utrSubmittedAt = now; pay.demo = false; }
  });
  store.flush();
  return { status: 200, body: { status: 'pending_verification', message: 'UTR submitted. Payment is pending verification — AgriNex will check the received amount before confirming.', order: safeOrder(store.read().orders.find(o => o.id === order.id)) } };
}
function qrSvg(intent) {
  const qr = new QRCode(-1, QRErrorCorrectLevel.M);
  qr.addData(intent); qr.make();
  const count = qr.getModuleCount(), quiet = 4, size = count + quiet * 2;
  let path = '';
  for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) {
    if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="UPI QR code"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

function requireAdmin(request) {
  const user = authUser(request);
  return user && user.role === 'admin' ? user : null;
}
function publicAdminUser(db, u) {
  const shop = db.shops.find(s => s.ownerUserId === u.id);
  const boy = db.deliveryBoys.find(x => x.id === u.id);
  return {
    id: u.id, name: u.name, email: u.email, mobile: u.mobile, role: u.role,
    village: u.village, address: u.address || '', status: u.status || 'active',
    suspended: Boolean(u.suspended), demo: Boolean(u.demo), createdAt: u.createdAt,
    shop: shop ? { id: shop.id, name: shop.name, approvalStatus: shop.approvalStatus, isOpen: shop.isOpen } : null,
    delivery: boy ? { approvalStatus: boy.approvalStatus, online: Boolean(boy.online), totalDeliveries: boy.totalDeliveries || 0 } : null,
    orders: db.orders.filter(o => o.farmerId === u.id).length
  };
}
function adminOrder(db, o) {
  const shop = db.shops.find(s => s.id === o.shopId);
  const boy = db.deliveryBoys.find(x => x.id === o.deliveryBoyId);
  return { ...o, otp: undefined, shopName: shop?.name || '', deliveryBoyName: boy?.name || '' };
}

async function adminRoute(request, url) {
  const isAdminPath = url.pathname.startsWith('/api/admin/');
  if (!isAdminPath) return null;
  const admin = requireAdmin(request);
  if (!admin) return jsonResponse({ message: 'You do not have access to this.' }, 403);
  const db = store.read();

  if (request.method === 'GET' && url.pathname === '/api/admin/permissions') {
    return jsonResponse({
      counts: {
        users: db.users.length,
        farmers: db.users.filter(u => u.role === 'farmer').length,
        shopkeepers: db.users.filter(u => u.role === 'shopkeeper').length,
        delivery: db.users.filter(u => u.role === 'delivery').length,
        pendingShops: db.shops.filter(s => s.approvalStatus === 'pending').length,
        pendingDelivery: db.deliveryBoys.filter(x => x.approvalStatus === 'pending').length,
        pendingPayments: db.orders.filter(o => o.paymentStatus === 'pending_verification').length,
        readyForPickup: db.orders.filter(o => o.status === 'ready_for_pickup').length,
        assigned: db.orders.filter(o => o.status === 'assigned').length
      }
    });
  }
  if (request.method === 'GET' && url.pathname === '/api/admin/users') {
    return jsonResponse({ users: db.users.map(u => publicAdminUser(db, u)) });
  }
  const userMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (request.method === 'PUT' && userMatch) {
    const body = await request.clone().json().catch(() => ({}));
    const status = String(body.status || '');
    if (!['active', 'blocked', 'suspended'].includes(status)) return jsonResponse({ message: 'Choose active, blocked or suspended.' }, 400);
    const target = db.users.find(u => u.id === decodeURIComponent(userMatch[1]));
    if (!target) return jsonResponse({ message: 'User not found.' }, 404);
    if (target.role === 'admin' && status !== 'active') return jsonResponse({ message: 'Admin accounts cannot be blocked or suspended.' }, 400);
    store.mutate(d => {
      const u = d.users.find(x => x.id === target.id);
      u.status = status === 'active' ? 'active' : 'blocked';
      u.suspended = status === 'suspended';
      if (status !== 'active') u.tokenVersion = (u.tokenVersion || 0) + 1;
      const boy = d.deliveryBoys.find(x => x.id === u.id);
      if (boy) {
        if (status === 'active' && boy.approvalStatus !== 'rejected') boy.approvalStatus = 'approved';
        if (status !== 'active') { boy.approvalStatus = 'suspended'; boy.online = false; }
      }
      d.shops.filter(s => s.ownerUserId === u.id).forEach(s => {
        if (status !== 'active' && s.approvalStatus === 'approved') {
          s.approvalStatus = 'suspended'; s.suspendedByAdmin = true; s.isOpen = false;
        } else if (status === 'active' && s.approvalStatus === 'suspended' && s.suspendedByAdmin) {
          s.approvalStatus = 'approved'; s.suspendedByAdmin = false; s.isOpen = true;
        }
      });
      store.audit(d, admin.id, 'USER_' + status.toUpperCase(), u.id, u.email);
    });
    store.flush();
    const fresh = store.read();
    return jsonResponse({ message: 'User ' + status + '.', user: publicAdminUser(fresh, fresh.users.find(u => u.id === target.id)) });
  }
  if (request.method === 'GET' && url.pathname === '/api/admin/shops') {
    return jsonResponse({ shops: db.shops.map(s => ({ ...s, owner: publicAdminUser(db, db.users.find(u => u.id === s.ownerUserId) || {}) })) });
  }
  const shopMatch = url.pathname.match(/^\/api\/admin\/shops\/([^/]+)\/approval$/);
  if (request.method === 'PUT' && shopMatch) {
    const body = await request.clone().json().catch(() => ({}));
    const status = String(body.status || '');
    if (!['approved', 'rejected', 'suspended', 'pending'].includes(status)) return jsonResponse({ message: 'Choose approved, rejected, suspended or pending.' }, 400);
    const shop = db.shops.find(s => s.id === decodeURIComponent(shopMatch[1]));
    if (!shop) return jsonResponse({ message: 'Shop not found.' }, 404);
    store.mutate(d => {
      const s = d.shops.find(x => x.id === shop.id);
      s.approvalStatus = status;
      s.isOpen = status === 'approved' ? true : false;
      s.suspendedByAdmin = status === 'suspended';
      store.audit(d, admin.id, 'SHOP_' + status.toUpperCase(), s.id, s.name);
    });
    store.flush();
    return jsonResponse({ message: 'Shop ' + status + '.', shop: store.read().shops.find(s => s.id === shop.id) });
  }
  if (request.method === 'GET' && url.pathname === '/api/admin/delivery-boys') {
    return jsonResponse({ deliveryBoys: db.deliveryBoys.map(boy => {
      const u = db.users.find(x => x.id === boy.id) || {};
      return { ...boy, email: u.email || '', userStatus: u.status || 'active', assignedOrders: db.orders.filter(o => o.deliveryBoyId === boy.id && !['delivered', 'cancelled'].includes(o.status)).length };
    }) });
  }
  const boyMatch = url.pathname.match(/^\/api\/admin\/delivery-boys\/([^/]+)\/approval$/);
  if (request.method === 'PUT' && boyMatch) {
    const body = await request.clone().json().catch(() => ({}));
    const status = String(body.status || '');
    if (!['approved', 'rejected', 'suspended', 'pending'].includes(status)) return jsonResponse({ message: 'Choose approved, rejected, suspended or pending.' }, 400);
    const boy = db.deliveryBoys.find(x => x.id === decodeURIComponent(boyMatch[1]));
    if (!boy) return jsonResponse({ message: 'Delivery partner not found.' }, 404);
    store.mutate(d => {
      const b = d.deliveryBoys.find(x => x.id === boy.id);
      const u = d.users.find(x => x.id === boy.id);
      b.approvalStatus = status;
      if (status !== 'approved') b.online = false;
      if (u) {
        u.status = status === 'approved' ? 'active' : status === 'pending' ? 'pending_delivery_approval' : 'blocked';
        u.suspended = status === 'suspended';
        if (status !== 'approved') u.tokenVersion = (u.tokenVersion || 0) + 1;
      }
      store.audit(d, admin.id, 'DELIVERY_' + status.toUpperCase(), b.id, b.name);
    });
    store.flush();
    return jsonResponse({ message: 'Delivery partner ' + status + '.', deliveryBoy: store.read().deliveryBoys.find(x => x.id === boy.id) });
  }
  if (request.method === 'GET' && url.pathname === '/api/admin/orders') {
    return jsonResponse({ orders: db.orders.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(o => adminOrder(db, o)) });
  }
  const assignMatch = url.pathname.match(/^\/api\/admin\/orders\/([^/]+)\/assign-delivery$/);
  if (request.method === 'POST' && assignMatch) {
    const body = await request.clone().json().catch(() => ({}));
    const order = db.orders.find(o => o.id === decodeURIComponent(assignMatch[1]));
    if (!order) return jsonResponse({ message: 'Order not found.' }, 404);
    if (!['ready_for_pickup', 'assigned'].includes(order.status)) return jsonResponse({ message: 'Delivery can be assigned only when the order is ready for pickup.' }, 409);
    if (order.paymentMode !== 'cod' && order.paymentStatus !== 'paid') return jsonResponse({ message: 'Payment is not verified yet. Verify UPI payment before assigning delivery.' }, 409);
    const deliveryBoyId = body.deliveryBoyId ? String(body.deliveryBoyId) : null;
    if (!deliveryBoyId) {
      store.mutate(d => {
        const o = d.orders.find(x => x.id === order.id);
        o.deliveryBoyId = null; o.status = 'ready_for_pickup';
        o.history.push({ status: 'ready_for_pickup', at: new Date().toISOString(), by: admin.id, note: 'Delivery unassigned by admin' });
        store.audit(d, admin.id, 'DELIVERY_UNASSIGNED', o.id, '');
      });
      store.flush();
      const fresh = store.read();
      return jsonResponse({ message: 'Delivery unassigned.', order: adminOrder(fresh, fresh.orders.find(o => o.id === order.id)) });
    }
    const boy = db.deliveryBoys.find(x => x.id === deliveryBoyId);
    const boyUser = db.users.find(u => u.id === deliveryBoyId);
    if (!boy || boy.approvalStatus !== 'approved' || !boyUser || boyUser.status !== 'active') {
      return jsonResponse({ message: 'Choose an approved, active delivery partner.' }, 400);
    }
    store.mutate(d => {
      const o = d.orders.find(x => x.id === order.id);
      o.deliveryBoyId = boy.id; o.status = 'assigned';
      o.deliveryRejects = (o.deliveryRejects || []).filter(id => id !== boy.id);
      o.history.push({ status: 'assigned', at: new Date().toISOString(), by: admin.id, deliveryBoyId: boy.id });
      store.audit(d, admin.id, 'DELIVERY_ASSIGNED', o.id, boy.name);
    });
    store.flush();
    const fresh = store.read();
    return jsonResponse({ message: 'Delivery assigned to ' + boy.name + '.', order: adminOrder(fresh, fresh.orders.find(o => o.id === order.id)) });
  }
  return null;
}

async function adapterRoute(request, url) {
  if (request.method === 'GET' && url.pathname === '/agrinex-adapter.js') {
    return new Response(CLIENT_JS, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } });
  }
  const adminResponse = await adminRoute(request, url);
  if (adminResponse) return adminResponse;
  if (request.method === 'GET' && url.pathname === '/api/payments/upi-qr.svg') {
    const intent = url.searchParams.get('intent') || '';
    let parsed;
    try { parsed = new URL(intent); } catch (_) { return jsonResponse({ message: 'Invalid UPI payment link.' }, 400); }
    const amount = Number(parsed.searchParams.get('am'));
    if (parsed.protocol !== 'upi:' || parsed.hostname !== 'pay' ||
        parsed.searchParams.get('pa') !== process.env.AGRINEX_UPI_ID ||
        !Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      return jsonResponse({ message: 'Invalid UPI payment link.' }, 400);
    }
    return new Response(qrSvg(intent), { headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' } });
  }
  if (request.method === 'POST' && url.pathname === '/api/payments/upi-utr') {
    const user = authUser(request);
    if (!user || user.role !== 'farmer') return jsonResponse({ message: 'Please login again.' }, 401);
    const body = await request.clone().json().catch(() => ({}));
    const order = store.read().orders.find(o => o.farmerId === user.id && o.paymentSessionId === String(body.sessionId || ''));
    if (!order) return jsonResponse({ message: 'Order not found.' }, 404);
    const out = submitUtr(order, cleanUtr(body.utr));
    return jsonResponse(out.body, out.status);
  }
  const statusMatch = url.pathname.match(/^\/api\/orders\/([^/]+)\/payment-status$/);
  if (request.method === 'POST' && statusMatch) {
    const user = authUser(request);
    if (!user || user.role !== 'farmer') return jsonResponse({ message: 'Please login again.' }, 401);
    const order = store.read().orders.find(o => o.id === decodeURIComponent(statusMatch[1]) && o.farmerId === user.id);
    if (!order) return jsonResponse({ message: 'Order not found.' }, 404);
    if (order.paymentStatus === 'paid') return jsonResponse({ status: 'paid', order: safeOrder(order) });
    if (order.status === 'cancelled') return jsonResponse({ message: 'This order was cancelled. Payment cannot be taken.' }, 409);
    const body = await request.clone().json().catch(() => ({}));
    if (body.utr) { const out = submitUtr(order, cleanUtr(body.utr)); return jsonResponse(out.body, out.status); }
    if (['upi', 'famapp'].includes(order.paymentMode)) {
      return jsonResponse({ status: 'pending_verification', message: 'Payment is pending verification. Enter the UTR/reference number after paying.', order: safeOrder(order) });
    }
    return null;
  }
  if (request.method === 'GET' && url.pathname === '/api/admin/payment-verifications') {
    const user = authUser(request);
    if (!user || user.role !== 'admin') return jsonResponse({ message: 'You do not have access to this.' }, 403);
    const orders = store.read().orders
      .filter(o => ['upi', 'famapp'].includes(o.paymentMode) && o.paymentStatus === 'pending_verification')
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(o => ({ ...o, otp: undefined }));
    return jsonResponse({ orders });
  }
  const verifyMatch = url.pathname.match(/^\/api\/admin\/orders\/([^/]+)\/payment-verify$/);
  if (request.method === 'POST' && verifyMatch) {
    const user = authUser(request);
    if (!user || user.role !== 'admin') return jsonResponse({ message: 'You do not have access to this.' }, 403);
    const body = await request.clone().json().catch(() => ({}));
    const action = String(body.action || '');
    if (!['verify', 'reject'].includes(action)) return jsonResponse({ message: 'Choose verify or reject.' }, 400);
    const order = store.read().orders.find(o => o.id === decodeURIComponent(verifyMatch[1]));
    if (!order) return jsonResponse({ message: 'Order not found.' }, 404);
    if (!['upi', 'famapp'].includes(order.paymentMode)) return jsonResponse({ message: 'This order is not a UPI payment order.' }, 400);
    if (order.paymentStatus === 'paid') return jsonResponse({ status: 'paid', message: 'Payment already verified.', order: safeOrder(order) });
    if (order.status === 'cancelled') return jsonResponse({ message: 'This order was cancelled.' }, 409);
    const now = new Date().toISOString();
    if (action === 'reject') {
      store.mutate(d => {
        const o = d.orders.find(x => x.id === order.id);
        o.paymentStatus = 'verification_failed'; o.paymentRejectedAt = now; o.paymentRejectedBy = user.id;
        const pay = d.payments.find(p => p.orderId === o.id);
        if (pay) { pay.status = 'verification_failed'; pay.rejectedAt = now; }
        store.audit(d, user.id, 'UPI_PAYMENT_REJECTED', o.id, o.customerUtr || '');
      });
      store.flush();
      return jsonResponse({ status: 'verification_failed', message: 'Payment marked not verified.', order: safeOrder(store.read().orders.find(o => o.id === order.id)) });
    }
    const utr = cleanUtr(body.utr || order.customerUtr || '');
    if (!validUtr(utr)) return jsonResponse({ message: 'A valid UTR/reference number is needed before verifying.' }, 400);
    if (utrUsedElsewhere(utr, order.id)) return jsonResponse({ message: 'This UTR/reference number is already used for another order.' }, 409);
    store.mutate(d => {
      const o = d.orders.find(x => x.id === order.id);
      o.paymentMode = 'upi'; o.paymentStatus = 'paid'; o.paidAt = now; o.utr = utr;
      o.customerUtr = o.customerUtr || utr; o.paymentVerifiedBy = user.id;
      const pay = d.payments.find(p => p.orderId === o.id);
      if (pay) { pay.mode = 'upi'; pay.status = 'paid'; pay.utr = utr; pay.customerUtr = pay.customerUtr || utr; pay.paidAt = now; pay.demo = false; }
      store.ledgerOnce(d, 'pay:' + o.id, { type: 'payment_received', orderId: o.id, amountPaise: o.payablePaise || o.totalPaise, mode: 'upi', utr });
      store.audit(d, user.id, 'UPI_PAYMENT_VERIFIED', o.id, utr);
    });
    store.flush();
    return jsonResponse({ status: 'paid', message: 'Payment verified.', order: safeOrder(store.read().orders.find(o => o.id === order.id)) });
  }
  return null;
}

async function augmentOrderResponse(request, url, response) {
  if (request.method !== 'POST' || url.pathname !== '/api/orders') return response;
  if (!response.headers.get('content-type')?.includes('application/json')) return response;
  const data = await response.clone().json().catch(() => null);
  if (!data?.order?.id) return response;
  const stored = store.read().orders.find(o => o.id === data.order.id);
  if (!stored || !['upi', 'famapp'].includes(stored.paymentMode)) return response;
  if (stored.paymentStatus !== 'paid' && stored.status !== 'cancelled') {
    store.mutate(d => {
      const o = d.orders.find(x => x.id === stored.id);
      o.paymentMode = 'upi'; o.paymentStatus = 'pending_verification'; o.upiId = process.env.AGRINEX_UPI_ID || '';
      const pay = d.payments.find(p => p.orderId === o.id);
      if (pay) { pay.mode = 'upi'; pay.status = 'pending_verification'; pay.demo = false; }
    });
    store.flush();
  }
  const order = store.read().orders.find(o => o.id === stored.id);
  const payablePaise = order.payablePaise || order.totalPaise;
  const upiIntent = 'upi://pay?' + new URLSearchParams({
    pa: process.env.AGRINEX_UPI_ID || '', pn: 'AgriNex', am: (payablePaise / 100).toFixed(2), cu: 'INR', tn: order.id
  }).toString();
  data.order = { ...data.order, ...order, otp: data.order.otp };
  data.payment = { ...(data.payment || {}), mode: 'upi', status: order.paymentStatus, sessionId: order.paymentSessionId,
    payablePaise, upiId: process.env.AGRINEX_UPI_ID || '', upiIntent, expiresAt: order.paymentExpiresAt, demo: false, manualVerification: true };
  const headers = new Headers(response.headers);
  headers.delete('content-length'); headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(data), { status: response.status, headers });
}

async function injectClientScript(request, url, response) {
  if (request.method !== 'GET' || url.pathname.startsWith('/api/')) return response;
  if (!response.headers.get('content-type')?.includes('text/html')) return response;
  const html = await response.clone().text();
  if (!html.includes('AgriNex') || html.includes('/agrinex-adapter.js')) return response;
  const headers = new Headers(response.headers);
  headers.delete('content-length'); headers.set('cache-control', 'no-store');
  return new Response(html.replace('</body>', '<script defer src="/agrinex-adapter.js?v=20261230-upi-account"></script></body>'),
    { status: response.status, headers });
}

async function handleWithDoc(request, env, ctx, loadDoc, persistDoc) {
  await init(env);
  let doc = await loadDoc();
  store.__setDB(doc);
  if (!store.read().users.length) await seedIfEmpty(store);
  const url = new URL(request.url);
  let response = await adapterRoute(request, url);
  if (!response) response = await app.handle(request, env);
  response = await augmentOrderResponse(request, url, response);
  response = await injectClientScript(request, url, response);
  if (store.__isDirty()) await persistDoc(JSON.stringify(store.__getDB()));
  return response;
}

// Single Durable Object owns the JSON document. KV whole-document writes from
// many isolates lost concurrent orders in live verification on 30 Dec 2026;
// serialising API requests here makes order/payment/admin writes consistent.
export class AgriNexDB {
  constructor(state, env) { this.state = state; this.env = env; }
  async fetch(request) {
    return this.state.blockConcurrencyWhile(async () => {
      const loadDoc = async () => {
        let doc = await this.state.storage.get('agrinex:db');
        if (!doc && this.env.KV) {
          const raw = await this.env.KV.get('agrinex:db');
          if (raw) { try { doc = JSON.parse(raw); } catch (_) {} }
        }
        return doc || null;
      };
      const persistDoc = async (json) => {
        await this.state.storage.put('agrinex:db', JSON.parse(json));
        if (this.env.KV) this.state.waitUntil(this.env.KV.put('agrinex:db', json).catch(() => {}));
      };
      return handleWithDoc(request, this.env, this.state, loadDoc, persistDoc);
    });
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/payments/upi-qr.svg' && env.DB_DO) {
      const id = env.DB_DO.idFromName('main');
      return env.DB_DO.get(id).fetch(request);
    }
    // Static/client/QR paths do not need the document; local tests without a
    // Durable Object binding fall back to the previous KV path.
    if (url.pathname.startsWith('/api/')) {
      return handleWithDoc(request, env, ctx,
        async () => { const raw = env.KV ? await env.KV.get('agrinex:db') : null; return raw ? JSON.parse(raw) : null; },
        async (json) => { if (env.KV) await env.KV.put('agrinex:db', json); });
    }
    await init(env);
    let response = await adapterRoute(request, url);
    if (!response) response = await app.handle(request, env);
    return injectClientScript(request, url, response);
  }
};
