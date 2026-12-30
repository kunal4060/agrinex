// AgriNex v2 end-to-end HTTP tests (Node >=18, built-in fetch, no deps).
//
// HOW TO RUN (fresh DB so demo seed + clean state):
//   AGRINEX_DB_FILE=/tmp/agrinex-test-db.json PORT=5000 node server.js   # terminal 1
//   PORT=5000 node tests/e2e.mjs                                          # terminal 2
// IMPORTANT: point AGRINEX_DB_FILE at a FRESH/throwaway file (delete it before
// booting) — never run this against the real data/local-db.json. The script
// creates real users/orders on whatever server it hits. Demo admin
// (admin@agrinex.demo / agrinex123) exists only on a freshly seeded DB.
// Optional: BASE_URL=http://localhost:5000 overrides PORT.
// Exit code 0 = all pass, 1 = at least one failure.
const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
const run = Date.now().toString(36);
const mob = n => '98' + String(10000000 + (Date.now() % 8999999) + n * 137).slice(-8);
let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; failures.push(name); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}
async function req(method, path, { token, body } = {}) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null; try { json = await r.json(); } catch {}
  return { status: r.status, json };
}
const signup = (role, n, extra = {}) => req('POST', '/api/auth/signup', { body: {
  name: `E2E ${role} ${run}`, mobile: mob(n), email: `e2e-${role}-${run}@test.local`,
  village: 'Pimpalgaon Baswant', password: 'e2epassword1', role,
  latitude: 20.1652, longitude: 73.9871, ...extra } });

async function main() {
  console.log(`AgriNex e2e against ${BASE} (run ${run})\n`);

  // --- health / config / guest ---
  let r = await req('GET', '/api/health');
  check('health ok', r.status === 200 && r.json?.ok === true, `status=${r.status}`);
  r = await req('GET', '/api/config');
  check('config: cod+demo modes, charges 100/50', r.status === 200 && r.json?.paymentModes?.cod === true
    && r.json?.deliveryCharge === 100 && r.json?.handlingCharge === 50, JSON.stringify(r.json));
  r = await req('GET', '/api/public/shops');
  check('guest shops list (seeded demo shops)', r.status === 200 && Array.isArray(r.json?.shops) && r.json.shops.length >= 1);
  const guestShopsBefore = r.json.shops.map(s => s.id);
  r = await req('GET', '/api/public/products');
  check('guest products list', r.status === 200 && Array.isArray(r.json?.products) && r.json.products.length >= 1);
  check('guest products expose no OTP/password fields', !JSON.stringify(r.json).match(/passwordHash|"otp"/));

  // --- signups ---
  const farmer = await signup('farmer', 1);
  check('signup farmer -> 201 + token', farmer.status === 201 && !!farmer.json?.token, `status=${farmer.status} ${JSON.stringify(farmer.json)}`);
  const farmerTok = farmer.json.token;
  const shopk = await signup('shopkeeper', 2, { shopName: `E2E Agro ${run}` });
  check('signup shopkeeper -> 201 + token + shopId', shopk.status === 201 && !!shopk.json?.token && !!shopk.json?.user?.shopId, `status=${shopk.status}`);
  const shopTok = shopk.json.token, shopId = shopk.json.user.shopId;
  const delivery = await signup('delivery', 3, { vehicle: 'Bike' });
  check('signup delivery -> pending approval, no token', delivery.status === 201 && delivery.json?.pendingApproval === true && !delivery.json?.token, `status=${delivery.status} ${JSON.stringify(delivery.json)}`);
  const labour = await signup('labour', 4);
  check('signup labour -> 201 + token', labour.status === 201 && !!labour.json?.token);
  const labourTok = labour.json.token;

  r = await req('POST', '/api/auth/login', { body: { email: `e2e-farmer-${run}@test.local`, password: 'wrong-password' } });
  check('login wrong password -> 401', r.status === 401, `status=${r.status}`);
  r = await req('POST', '/api/auth/login', { body: { email: `e2e-delivery-${run}@test.local`, password: 'e2epassword1' } });
  check('pending delivery login -> 403', r.status === 403, `status=${r.status}`);

  // --- pending shop invisible, admin approves shop + delivery ---
  r = await req('GET', '/api/public/shops');
  check('pending shop NOT visible to guests', !r.json.shops.some(s => s.id === shopId));
  const admin = await req('POST', '/api/auth/login', { body: { email: 'admin@agrinex.demo', password: 'agrinex123' } });
  check('admin demo login', admin.status === 200 && admin.json?.user?.role === 'admin', `status=${admin.status} (fresh seeded DB required)`);
  const adminTok = admin.json.token;
  r = await req('PUT', `/api/admin/shops/${shopId}/approval`, { token: adminTok, body: { status: 'approved' } });
  check('admin approves shop', r.status === 200, `status=${r.status}`);
  r = await req('GET', '/api/public/shops');
  check('approved shop now visible to guests', r.json.shops.some(s => s.id === shopId));
  r = await req('GET', '/api/admin/users', { token: adminTok });
  const deliveryUser = r.json.users.find(u => u.email === `e2e-delivery-${run}@test.local`);
  check('admin sees pending delivery user', !!deliveryUser);
  r = await req('PUT', `/api/admin/users/${deliveryUser.id}`, { token: adminTok, body: { status: 'active' } });
  check('admin approves delivery user', r.status === 200, `status=${r.status}`);
  const deliveryLogin = await req('POST', '/api/auth/login', { body: { email: `e2e-delivery-${run}@test.local`, password: 'e2epassword1' } });
  check('approved delivery can login', deliveryLogin.status === 200 && !!deliveryLogin.json?.token);
  const deliveryTok = deliveryLogin.json.token;

  // --- shopkeeper adds product from master catalogue ---
  r = await req('GET', '/api/shopkeeper/master-catalogue?q=urea', { token: shopTok });
  const master = r.json?.products?.[0];
  check('master catalogue search returns product', r.status === 200 && !!master, `status=${r.status}`);
  r = await req('POST', '/api/shopkeeper/products', { token: shopTok, body: { masterId: master.id, price: 400, stock: 10 } });
  check('shopkeeper adds master product @ ₹400 stock 10', r.status === 201 && r.json?.product?.price === 400, `status=${r.status} ${JSON.stringify(r.json)}`);
  const productId = r.json.product.id;
  const stockOf = async () => (await req('GET', `/api/public/products?shopId=${shopId}`)).json.products.find(p => p.id === productId)?.stock;
  check('product visible publicly with stock 10', (await stockOf()) === 10);

  // --- COD order: server must ignore fake client price ---
  r = await req('POST', '/api/orders', { token: farmerTok, body: {
    items: [{ id: productId, qty: 2, price: 1, name: 'HACKED FREE' }],
    paymentMode: 'cod', village: 'Pimpalgaon Baswant', address: 'E2E address',
    idempotencyKey: `e2e-cod-${run}` } });
  const cod = r.json?.order;
  check('COD order placed (201, pending_shop)', r.status === 201 && cod?.status === 'pending_shop', `status=${r.status} ${JSON.stringify(r.json)}`);
  check('server price enforced: total = 2×₹400 + ₹150 charges = ₹950 (fake ₹1 ignored)',
    cod?.totalPaise === 95000 && cod?.subtotalPaise === 80000 && cod?.items?.[0]?.price === 400,
    `totalPaise=${cod?.totalPaise} subtotalPaise=${cod?.subtotalPaise} itemPrice=${cod?.items?.[0]?.price}`);
  check('OTP not leaked in order-creation response', !cod?.otp);
  check('stock decremented 10 -> 8', (await stockOf()) === 8);
  // idempotent replay of same order key
  const replay = await req('POST', '/api/orders', { token: farmerTok, body: {
    items: [{ id: productId, qty: 2 }], paymentMode: 'cod', idempotencyKey: `e2e-cod-${run}` } });
  check('order idempotency-key replay returns same order, no double stock cut',
    replay.json?.order?.id === cod.id && (await stockOf()) === 8);

  // --- demo payment order + confirm + duplicate confirm ---
  r = await req('POST', '/api/orders', { token: farmerTok, body: {
    items: [{ id: productId, qty: 1 }], paymentMode: 'demo', village: 'Pimpalgaon Baswant' } });
  const demoOrder = r.json?.order;
  check('demo payment order placed with session', r.status === 201 && !!r.json?.payment?.sessionId && demoOrder?.paymentStatus === 'pending', `status=${r.status} ${JSON.stringify(r.json?.payment)}`);
  r = await req('POST', `/api/orders/${demoOrder.id}/payment-status`, { token: farmerTok, body: { confirmDemo: true } });
  check('demo payment confirm -> paid', r.status === 200 && r.json?.status === 'paid' && r.json?.order?.paymentStatus === 'paid', JSON.stringify(r.json));
  const paidAt = r.json.order.paidAt;
  r = await req('POST', `/api/orders/${demoOrder.id}/payment-status`, { token: farmerTok, body: { confirmDemo: true } });
  check('duplicate demo confirm idempotent (still paid, same paidAt)', r.status === 200 && r.json?.status === 'paid' && r.json?.order?.paidAt === paidAt);

  // --- fulfil COD order: shop accept/ready, delivery accept/pickup/out, OTP ---
  const act = (token, id, body) => req('PUT', `/api/orders/${id}/action`, { token, body });
  r = await act(farmerTok, cod.id, { action: 'accept' });
  check('farmer cannot shop-accept own order (403)', r.status === 403, `status=${r.status}`);
  r = await act(shopTok, cod.id, { action: 'ready' });
  check('shop ready before accept rejected (409 state machine)', r.status === 409, `status=${r.status}`);
  r = await act(shopTok, cod.id, { action: 'accept' });
  check('shop accept -> shop_accepted, no OTP in shop view', r.status === 200 && r.json?.order?.status === 'shop_accepted' && !r.json?.order?.otp);
  r = await act(shopTok, cod.id, { action: 'ready' });
  check('shop ready -> ready_for_pickup', r.status === 200 && r.json?.order?.status === 'ready_for_pickup');
  r = await req('GET', '/api/delivery/me', { token: deliveryTok });
  const earningsBefore = r.json.earnings;
  const seenByDelivery = r.json.orders.find(o => o.id === cod.id);
  check('delivery sees ready order without OTP/farmer mobile', !!seenByDelivery && !seenByDelivery.otp && !seenByDelivery.farmerMobile);
  r = await act(deliveryTok, cod.id, { action: 'accept' });
  check('delivery accept -> assigned', r.status === 200 && r.json?.order?.status === 'assigned');
  r = await act(deliveryTok, cod.id, { action: 'out_for_delivery' });
  check('out_for_delivery before pickup rejected (409)', r.status === 409, `status=${r.status}`);
  r = await act(deliveryTok, cod.id, { action: 'pickup' });
  check('delivery pickup -> picked_up', r.status === 200 && r.json?.order?.status === 'picked_up');
  r = await act(deliveryTok, cod.id, { action: 'out_for_delivery' });
  check('delivery out -> out_for_delivery, OTP still hidden from delivery', r.status === 200 && r.json?.order?.status === 'out_for_delivery' && !r.json?.order?.otp);
  r = await req('GET', '/api/farmer/orders', { token: farmerTok });
  const otp = r.json.orders.find(o => o.id === cod.id)?.otp;
  check('farmer sees 6-digit OTP when out_for_delivery', /^\d{6}$/.test(otp || ''), `otp=${otp}`);
  const wrongOtp = otp === '000000' ? '111111' : '000000';
  r = await act(deliveryTok, cod.id, { action: 'delivered', otp: wrongOtp });
  check('wrong OTP rejected (400), order not delivered', r.status === 400, `status=${r.status}`);
  r = await act(deliveryTok, cod.id, { action: 'delivered', otp });
  check('correct OTP -> delivered + COD collected', r.status === 200 && r.json?.order?.status === 'delivered' && r.json?.order?.paymentStatus === 'cod_collected', JSON.stringify(r.json?.order?.status));
  r = await req('GET', '/api/delivery/me', { token: deliveryTok });
  check('wallet earning credited ₹100 once', r.json.earnings === earningsBefore + 100, `before=${earningsBefore} after=${r.json.earnings}`);
  r = await act(deliveryTok, cod.id, { action: 'delivered', otp });
  check('replayed delivered action fails (409)', r.status === 409, `status=${r.status}`);
  r = await req('GET', '/api/delivery/me', { token: deliveryTok });
  check('earning NOT double-credited after replay', r.json.earnings === earningsBefore + 100, `earnings=${r.json.earnings}`);

  // --- farmer cancel + stock restore (stock now 7 after COD 2 + demo 1) ---
  const stockBeforeCancelOrder = await stockOf();
  r = await req('POST', '/api/orders', { token: farmerTok, body: { items: [{ id: productId, qty: 3 }], paymentMode: 'cod' } });
  const cancelOrder = r.json.order;
  check('cancel-test order placed, stock cut by 3', r.status === 201 && (await stockOf()) === stockBeforeCancelOrder - 3);
  r = await act(farmerTok, cancelOrder.id, { action: 'cancel' });
  check('farmer cancel -> cancelled', r.status === 200 && r.json?.order?.status === 'cancelled');
  check('stock restored after cancel', (await stockOf()) === stockBeforeCancelOrder, `stock=${await stockOf()} expected=${stockBeforeCancelOrder}`);
  r = await act(farmerTok, cancelOrder.id, { action: 'cancel' });
  check('double cancel rejected (409, no double stock restore)', r.status === 409 && (await stockOf()) === stockBeforeCancelOrder);

  // --- labour team + request + accept ---
  r = await req('PUT', '/api/labour/team', { token: labourTok, body: {
    name: `E2E Labour Team ${run}`, village: 'Lasalgaon', count: 2,
    labourNames: 'Raju, Sandeep', leaderMobile: mob(4), rate: 450, work: 'Onion planting', online: true } });
  check('labour team saved', r.status === 200 && !!r.json?.team?.id, `status=${r.status} ${JSON.stringify(r.json)}`);
  const teamId = r.json.team.id;
  r = await req('GET', '/api/labour/teams');
  check('labour team publicly listed', r.json.teams.some(t => t.id === teamId));
  r = await req('POST', '/api/labour/requests', { token: farmerTok, body: { teamId, work: 'Onion planting', date: '2027-01-05' } });
  check('farmer labour request -> pending', r.status === 201 && r.json?.request?.status === 'pending', `status=${r.status}`);
  const labourReqId = r.json.request.id;
  r = await req('GET', '/api/labour/requests', { token: labourTok });
  check('labour sees incoming request', r.json.requests.some(x => x.id === labourReqId));
  r = await req('PUT', `/api/labour/requests/${labourReqId}`, { token: labourTok, body: { status: 'accepted' } });
  check('labour accepts request', r.status === 200, `status=${r.status}`);

  // --- AI guardrails (demo mode when no GEMINI_API_KEY) ---
  r = await req('POST', '/api/ai/chat', { body: { message: 'Tell me a cricket movie story and a joke', lang: 'en' } });
  check('AI off-topic refusal', r.status === 200 && r.json?.mode === 'refusal', JSON.stringify(r.json));
  r = await req('POST', '/api/ai/chat', { body: { message: 'My tomato crop leaves are turning yellow, what disease is this?', lang: 'en' } });
  check('AI farming question answered (demo/ai, not refusal)', r.status === 200 && r.json?.mode !== 'refusal' && (r.json?.reply || '').length > 20, JSON.stringify(r.json));
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  r = await req('POST', '/api/ai/chat', { body: { message: 'What disease is on this leaf?', lang: 'en', image: png1x1 } });
  check('AI photo reply (demo-labelled when no key)', r.status === 200 && (r.json?.reply || '').length > 20
    && (r.json.mode !== 'demo' || /demo/i.test(r.json.reply)), JSON.stringify(r.json));

  // --- announcements + admin overview ---
  r = await req('POST', '/api/admin/announcements', { token: adminTok, body: { message: `E2E announcement ${run}`, audience: 'all' } });
  check('admin posts announcement', r.status === 201, `status=${r.status}`);
  r = await req('GET', '/api/announcements', { token: farmerTok });
  check('farmer sees announcement', r.status === 200 && r.json.announcements.some(a => a.message.includes(run)));
  r = await req('GET', '/api/admin/overview', { token: adminTok });
  check('admin overview stats present', r.status === 200 && r.json?.stats?.orders >= 3 && r.json?.stats?.farmers >= 1, JSON.stringify(r.json?.stats));

  // --- unauthorized access ---
  r = await req('GET', '/api/admin/overview', { token: farmerTok });
  check('farmer hitting admin API -> 403', r.status === 403, `status=${r.status}`);
  r = await req('GET', '/api/me');
  check('no token -> 401', r.status === 401, `status=${r.status}`);
  r = await req('GET', '/api/me', { token: 'not.a.real.token' });
  check('garbage token -> 401', r.status === 401, `status=${r.status}`);
  r = await signup('admin', 9);
  check('role=admin signup rejected (400, no self-admin)', r.status === 400 && !r.json?.token, `status=${r.status}`);
  r = await req('POST', '/api/orders', { token: shopTok, body: { items: [{ id: productId, qty: 1 }], paymentMode: 'cod' } });
  check('shopkeeper cannot place farmer order (403)', r.status === 403, `status=${r.status}`);

  console.log(`\n${pass} passed, ${fail} failed, ${pass + fail} total`);
  if (fail) console.log('Failed: ' + failures.join(' | '));
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error('E2E crashed:', e.message, '\nIs the server running? See header comment.'); process.exit(1); });
