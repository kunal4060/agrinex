// AgriNex Worker entry (adapter layer).
// Original AgriNex/server.js + lib/* run unchanged; this file only:
//  1. copies Worker env/secrets into process.env (original code reads it),
//  2. preloads the JSON document from KV into the store adapter,
//  3. seeds demo data exactly as original lib/seed.js does when DB is empty,
//  4. persists the document back to KV after mutations.
import store from './store-d1.js';

const ENV_KEYS = [
  'NODE_ENV', 'SEED_DEMO', 'ALLOW_DEMO_PAYMENT', 'JWT_SECRET',
  'ADMIN_BOOTSTRAP_KEY', 'GEMINI_API_KEY', 'GEMINI_MODEL',
  'DATA_GOV_API_KEY', 'SUPPORT_PHONE', 'SUPPORT_WHATSAPP'
  // FAMAPP_* deliberately never set: real payment gateway stays off,
  // only COD + labelled demo UPI run.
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

export default {
  async fetch(request, env, ctx) {
    await init(env);
    // Load document (single-row JSON store in D1).
    let doc = null;
    try {
      const raw = await env.KV.get('agrinex:db');
      if (raw) doc = JSON.parse(raw);
    } catch (e) {
      console.error('[agrinex] KV load failed', e.message);
    }
    store.__setDB(doc);
    if (!store.read().users.length) {
      await seedIfEmpty(store);
    }
    const response = await app.handle(request, env);
    if (store.__isDirty()) {
      const json = JSON.stringify(store.__getDB());
      ctx.waitUntil(
        env.KV.put('agrinex:db', json)
          .catch((e) => console.error('[agrinex] KV persist failed', e.message))
      );
    }
    return response;
  }
};
