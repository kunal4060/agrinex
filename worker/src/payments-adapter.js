'use strict';
/* AgriNex Worker payment adapter.
   Direct UPI collect only: the customer's UPI app pays the owner's UPI ID.
   No FamApp gateway, app login, API key, OTP, PIN or password is involved.
   Without a gateway there is no automatic confirmation, so every UPI order
   stays pending_verification until an admin checks the received payment. */
const crypto = require('crypto');

const config = () => ({
  upiId: process.env.AGRINEX_UPI_ID || '',
  demoAllowed: false,
  gatewayUrl: '',
  gatewayApiKey: ''
});

function modes() {
  const c = config();
  // famapp remains the original frontend's internal value for its UPI radio;
  // it does not mean the FamApp gateway is connected.
  return { cod: true, demo: false, famapp: Boolean(c.upiId), upi: Boolean(c.upiId), manualVerification: true };
}

function upiIntent({ upiId, name, amountPaise, note }) {
  const p = new URLSearchParams({
    pa: upiId,
    pn: name || 'AgriNex',
    am: (amountPaise / 100).toFixed(2),
    cu: 'INR',
    tn: String(note || '').slice(0, 80)
  });
  return 'upi://pay?' + p.toString();
}

async function createSession({ order, mode }) {
  const c = config();
  if (mode === 'cod') return { mode, status: 'cod', sessionId: null, payablePaise: order.totalPaise };
  if (mode === 'demo') {
    throw Object.assign(new Error('Demo payment is disabled. Please choose UPI or Cash on Delivery.'), { status: 403 });
  }
  if (mode === 'famapp' || mode === 'upi') {
    if (!c.upiId) {
      throw Object.assign(new Error('Online UPI is not configured yet. Please choose Cash on Delivery.'), { status: 503 });
    }
    const sessionId = 'UPI-' + order.id.replace(/^ORD-/, '') + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    return {
      mode: 'upi',
      status: 'pending_verification',
      sessionId,
      payablePaise: order.totalPaise,
      upiId: c.upiId,
      upiIntent: upiIntent({ upiId: c.upiId, name: 'AgriNex', amountPaise: order.totalPaise, note: order.id }),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      manualVerification: true,
      note: 'Pay in your UPI app, then enter the UTR/reference number. AgriNex will verify it manually.'
    };
  }
  throw Object.assign(new Error('Unknown payment mode.'), { status: 400 });
}

async function sessionStatus() {
  return { status: 'pending_verification' };
}

async function cancelSession() {}

module.exports = { modes, createSession, sessionStatus, cancelSession, upiIntent, config };
