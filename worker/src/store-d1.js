// D1-backed store adapter with the exact sync API of original lib/store.js.
// Entry worker preloads the JSON document from D1 before routing and
// persists it after the response if mutated. Original store.js untouched.
const crypto = require('crypto');

function emptyDB() {
  return {
    users: [], socialUsers: [], shops: [], products: [], orders: [],
    payments: [], ledger: [], labourTeams: [], labourRequests: [],
    labourWorkRecords: [], deliveryBoys: [], announcements: [],
    complaints: [], mandiPrices: [], schemes: [], auditLogs: [],
    adminInvitations: [], assistedOtps: [], aiChats: [],
    meta: { version: 2, createdAt: new Date().toISOString() }
  };
}
function ensureCollections(db) {
  const e = emptyDB();
  for (const k of Object.keys(e)) if (db[k] === undefined) db[k] = e[k];
  return db;
}
let db = null;
let dirty = false;
function __setDB(doc) { db = ensureCollections(doc || emptyDB()); dirty = false; }
function __getDB() { return db; }
function __isDirty() { return dirty; }
function read() { if (!db) __setDB(emptyDB()); return db; }
function mutate(fn) { const d = read(); const out = fn(d); dirty = true; return out; }
function flush() { dirty = true; }
function id(prefix) { return (prefix ? prefix + '-' : '') + crypto.randomUUID(); }
function audit(d, actorId, action, targetId, details) {
  d.auditLogs.unshift({ id: id('log'), actorId: String(actorId || ''), action, targetId: String(targetId || ''), details: String(details || '').slice(0, 500), createdAt: new Date().toISOString() });
  d.auditLogs = d.auditLogs.slice(0, 1000);
}
function ledgerOnce(d, key, entry) {
  if (d.ledger.some(l => l.key === key)) return false;
  d.ledger.push({ id: id('led'), key, createdAt: new Date().toISOString(), ...entry });
  return true;
}
module.exports = { read, mutate, flush, id, audit, ledgerOnce, dbFile: 'd1:agrinex-db', emptyDB, __setDB, __getDB, __isDirty };
