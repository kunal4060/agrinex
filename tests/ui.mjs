// Regression checks for the buildless UI. Run directly with Node 18 or newer.
import { readFileSync, existsSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { createContext, runInContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const root = resolve(process.argv[2] || fileURLToPath(new URL('../public', import.meta.url)));
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const html = read('index.html');
const scripts = [...html.matchAll(/<script [^>]*src="([^"]+)"/g)].map((m) => m[1]);
const mode = html.match(/data-mode="([a-z]+)"/)[1];
const stub = { addEventListener() {} };
const context = createContext({
  document: { ...stub, querySelector: () => ({}), documentElement: { dataset: { mode } } },
  navigator: { language: 'en-IN' },
  location: { protocol: 'file:', hostname: '' },
  window: stub,
  matchMedia: () => ({ matches: false }),
  URLSearchParams,
  ResizeObserver: class {},
  IntersectionObserver: class {},
});
const run = (s) => runInContext(s, context);
for (const file of scripts) runInContext(read(file), context, { filename: file });
assert.equal(run('STATIC_DEMO'), true);
assert.equal(run('demoProducts.length'), 11);
const shops = (await run("api('/api/public/shops')")).shops;
for (const shop of shops) {
  const { products } = await run("api('/api/public/products?shopId=" + shop.id + "')");
  assert.equal(products.length, shop.productCount);
  assert.ok(products.every((p) => p.shopId === shop.id));
}
for (const lang of ['en', 'hi', 'mr']) {
  run("lang='" + lang + "'");
  const cards = run('demoProducts.map(productCard)');
  for (const card of cards) {
    assert.match(card, /data-add/);
    assert.doesNotMatch(card, /undefined|\{count\}/);
  }
  assert.ok(run("sampleReply({message:t('ai.qYellow')})!==sampleReply({message:'...'})"));
  assert.ok(run("sampleReply({message:t('ai.qSpray')})!==sampleReply({message:'...'})"));
  assert.ok(run("sampleReply({message:t('ai.qLeaf')})!==sampleReply({message:'...'})"));
  assert.equal(run('new Set(Object.keys(window.I18N.en).filter(k=>!window.I18N[lang][k])).size'), 0);
  assert.doesNotMatch(run("shopCard({...demoShops[0],name:'<test>'})"), /<test>/);
  assert.doesNotMatch(run("productCard({...demoProducts[0],name:'<test>'})"), /<test>/);
}
run('cart=[{...demoProducts[0],qty:1},{...demoProducts[3],qty:1}]');
assert.equal(run('cartCount()'), 2);
assert.equal(run('cartTotal()'), 1130);
assert.equal(run('totalWithFees()'), 1280);
assert.match(run('bill()'), /1,280/);
assert.match(run('productCard(demoProducts[0])'), /data-dec/);
assert.equal(run('ORDER_STEPS.length'), 7);
assert.ok(run('ORDER_STEPS.every(s=>lines[STEP_ICON[s]])'));
for (const path of ['/api/auth/login', '/api/orders', '/api/complaints', '/api/labour/requests']) {
  await assert.rejects(run("api('" + path + "',{method:'POST'})"));
}
const apiMode = createContext({ ...context, location: { hostname: 'localhost', protocol: 'http:' } });
for (const file of scripts) runInContext(read(file), apiMode, { filename: file });
assert.equal(runInContext('STATIC_DEMO', apiMode), mode === 'preview');
const cache = createContext({
  self: { ...stub, registration: { scope: 'https://example.test/agrinex/' } },
  URL,
});
runInContext(read('sw.js'), cache);
for (const path of runInContext('CORE', cache)) assert.ok(existsSync(resolve(root, path)), path);
for (const file of scripts) assert.ok(runInContext('CORE', cache).includes(file));
console.log(
  'UI tests passed for ' +
    mode +
    ' and file preview. Checked scripts, asset paths, language keys, sample replies, cards, totals, order states and demo restrictions.',
);
