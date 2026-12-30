'use strict';
/* AgriNex v2 JSON store.
   Fixes v1 criticals: non-atomic writes, silent empty-DB on parse error,
   lost-update races. Strategy: single in-memory DB object, all mutations
   through mutate() (synchronous, so no interleaving), atomic tmp+rename
   write, rotating backup, loud failure + backup restore on corruption. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dataDir = path.join(__dirname, '..', 'data');
const dbFile = process.env.AGRINEX_DB_FILE || path.join(dataDir, 'local-db.json');
const backupFile = dbFile + '.bak';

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
function load() {
  if (db) return db;
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  if (!fs.existsSync(dbFile)) { db = emptyDB(); persist(); return db; }
  try {
    db = ensureCollections(JSON.parse(fs.readFileSync(dbFile, 'utf8')));
  } catch (err) {
    console.error('[store] DB parse failed:', err.message);
    if (fs.existsSync(backupFile)) {
      try {
        db = ensureCollections(JSON.parse(fs.readFileSync(backupFile, 'utf8')));
        console.error('[store] Restored DB from backup. Investigate corruption!');
        persist();
        return db;
      } catch (_) { /* fall through */ }
    }
    // Never silently wipe: keep corrupt file for forensics, start empty only
    // after preserving it.
    const corrupt = dbFile + '.corrupt-' + Date.now();
    fs.renameSync(dbFile, corrupt);
    console.error('[store] Corrupt DB preserved at', corrupt, '- starting with empty DB.');
    db = emptyDB(); persist();
  }
  return db;
}
let writeTimer = null;
function persist() {
  const tmp = dbFile + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, dbFile); // atomic on same filesystem
  try { fs.copyFileSync(dbFile, backupFile); } catch (_) {}
}
function schedulePersist() {
  if (writeTimer) return;
  writeTimer = setTimeout(() => { writeTimer = null; try { persist(); } catch (e) { console.error('[store] persist failed', e); } }, 50);
  if (writeTimer.unref) writeTimer.unref();
}
/** Run a synchronous mutation; persists after. Returns fn result. */
function mutate(fn) {
  const d = load();
  const out = fn(d);
  schedulePersist();
  return out;
}
function read() { return load(); }
function flush() { if (writeTimer) { clearTimeout(writeTimer); writeTimer = null; } persist(); }
function id(prefix) { return (prefix ? prefix + '-' : '') + crypto.randomUUID(); }
function audit(d, actorId, action, targetId, details) {
  d.auditLogs.unshift({ id: id('log'), actorId: String(actorId || ''), action, targetId: String(targetId || ''), details: String(details || '').slice(0, 500), createdAt: new Date().toISOString() });
  d.auditLogs = d.auditLogs.slice(0, 1000);
}
/** Append-only money ledger; unique key prevents double-credit. */
function ledgerOnce(d, key, entry) {
  if (d.ledger.some(l => l.key === key)) return false;
  d.ledger.push({ id: id('led'), key, createdAt: new Date().toISOString(), ...entry });
  return true;
}
module.exports = { read, mutate, flush, id, audit, ledgerOnce, dbFile, emptyDB };
