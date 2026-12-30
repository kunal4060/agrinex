'use strict';
/* AgriNex payment adapter.
   Owner decision (30 Dec 2026): NO Razorpay. Online payment = FamApp Gateway
   (github.com/UmangSattawan/famapp-gateway, audited in
   research/11-famapp-gateway-audit.md — verdict: do NOT use as-is for real
   money; forgeable email confirmation, ToS risk, wallet limits).
   AgriNex therefore:
   - talks to the gateway only from the backend, never exposes it publicly;
   - treats gateway "PAID" as one signal and records UTR/session mapping
     idempotently in its own ledger;
   - keeps COD first-class and a clearly-labelled DEMO/mock mode that
     replicates FAM_ session IDs + unique-paise + 5-min expiry so the full
     checkout flow can be tested with zero credentials.
   The Gmail app password lives ONLY in the gateway's config, never here.
   All amounts are integer paise internally. */
const crypto = require('crypto');

const config = () => ({
  gatewayUrl: (process.env.FAMAPP_GATEWAY_URL || '').replace(/\/$/, ''),
  gatewayApiKey: process.env.FAMAPP_GATEWAY_API_KEY || '',
  upiId: process.env.FAMAPP_UPI_ID || '',
  demoAllowed: process.env.ALLOW_DEMO_PAYMENT === '1' || (process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEMO_PAYMENT !== '0')
});
function modes() {
  const c = config();
  return { cod: true, demo: c.demoAllowed, famapp: Boolean(c.gatewayUrl && c.gatewayApiKey) };
}
function upiIntent({ upiId, name, amountPaise, note }) {
  const p = new URLSearchParams({
    pa: upiId, pn: name || 'AgriNex',
    am: (amountPaise / 100).toFixed(2), cu: 'INR',
    tn: String(note || '').slice(0, 80)
  });
  return 'upi://pay?' + p.toString();
}
/**
 * Create a payment session. Returns
 * {mode,status,sessionId,payablePaise,upiIntent,expiresAt,demo?}
 * payablePaise may differ by a few paise (unique-paise matching) — the UI
 * MUST show this exact amount.
 */
async function createSession({ order, mode }) {
  const c = config();
  if (mode === 'cod') return { mode, status: 'cod', sessionId: null, payablePaise: order.totalPaise };
  if (mode === 'demo') {
    if (!c.demoAllowed) throw Object.assign(new Error('Demo payment is disabled in production.'), { status: 403 });
    const sessionId = 'FAM_' + crypto.randomBytes(4).toString('hex').toUpperCase();
    const paise = crypto.randomInt(1, 100);
    const payablePaise = Math.floor(order.totalPaise / 100) * 100 + paise;
    return {
      mode, status: 'pending', demo: true, sessionId, payablePaise,
      upiIntent: upiIntent({ upiId: 'demo@fam', name: 'AgriNex DEMO', amountPaise: payablePaise, note: sessionId }),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      note: 'DEMO payment — no real money moves.'
    };
  }
  if (mode === 'famapp') {
    if (!c.gatewayUrl || !c.gatewayApiKey) {
      throw Object.assign(new Error('Online UPI is not configured yet. Please choose Cash on Delivery.'), { status: 503 });
    }
    // Audited gateway contract: POST /api/orders {amount, uniquePaise,
    // deviceId(unique per attempt), metadata}. Never pass `note` — it would
    // replace the FAM_ session ID in the UPI note and break matching.
    const res = await fetch(c.gatewayUrl + '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': c.gatewayApiKey },
      body: JSON.stringify({
        amount: order.totalPaise / 100,
        uniquePaise: true,
        deviceId: 'agrinex-' + order.id + '-' + crypto.randomBytes(4).toString('hex'),
        metadata: { agrinexOrderId: order.id }
      }),
      signal: AbortSignal.timeout(10000)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.orderId) {
      throw Object.assign(new Error(data.message || 'Payment gateway could not create a session. Try Cash on Delivery.'), { status: 502 });
    }
    return {
      mode, status: 'pending', sessionId: data.orderId,
      payablePaise: Math.round(Number(data.amount) * 100),
      upiIntent: data.upiLink || null,
      expiresAt: data.expiresAt || new Date(Date.now() + 5 * 60 * 1000).toISOString()
    };
  }
  throw Object.assign(new Error('Unknown payment mode.'), { status: 400 });
}
/** Poll gateway. Returns {status:'paid'|'pending'|'expired'|'failed', utr} */
async function sessionStatus(sessionId) {
  const c = config();
  if (!c.gatewayUrl || !c.gatewayApiKey) return { status: 'pending' };
  const res = await fetch(c.gatewayUrl + '/api/orders/' + encodeURIComponent(sessionId), {
    headers: { 'x-api-key': c.gatewayApiKey }, signal: AbortSignal.timeout(10000)
  });
  const data = await res.json().catch(() => ({}));
  const s = String(data.status || '').toLowerCase();
  if (data.paid || ['paid', 'success', 'completed'].includes(s)) return { status: 'paid', utr: data.transactionId || data.utr || null };
  if (['expired', 'timeout'].includes(s)) return { status: 'expired' };
  if (['failed', 'rejected', 'cancelled'].includes(s)) return { status: 'failed' };
  return { status: 'pending' };
}
async function cancelSession(sessionId) {
  const c = config();
  if (!c.gatewayUrl || !c.gatewayApiKey || !sessionId) return;
  try {
    await fetch(c.gatewayUrl + '/api/orders/' + encodeURIComponent(sessionId) + '/cancel', {
      method: 'POST', headers: { 'x-api-key': c.gatewayApiKey }, signal: AbortSignal.timeout(5000)
    });
  } catch (_) {}
}
module.exports = { modes, createSession, sessionStatus, cancelSession, upiIntent, config };
