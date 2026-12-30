// Small shims for Node modules the original code requires, so original
// files run unchanged on Cloudflare Workers (nodejs_compat).
const crypto = require('crypto');
const master = require('../../AgriNex/data/farm-products.json');

const fsShim = {
  readFileSync(file) {
    if (String(file).includes('farm-products.json')) return JSON.stringify(master);
    throw Object.assign(new Error('ENOENT: ' + file), { code: 'ENOENT' });
  },
  existsSync() { return false; },
  mkdirSync() {}, writeFileSync() {}, renameSync() {}, copyFileSync() {}
};

const pathShim = {
  join: (...parts) => parts.join('/').replace(/\/+/g, '/'),
  dirname: (p) => String(p).split('/').slice(0, -1).join('/') || '/',
  basename: (p) => String(p).split('/').pop()
};

const dotenvShim = { config() { return {}; } };

// HS256 JWT, same sign/verify surface server.js uses.
const b64url = (buf) => Buffer.from(buf).toString('base64url');
function jwtSign(payload, secret, opts = {}) {
  const now = Math.floor(Date.now() / 1000);
  const exp = opts.expiresIn === '7d' ? now + 7 * 86400 : now + 3600;
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp }));
  const sig = crypto.createHmac('sha256', secret).update(head + '.' + body).digest('base64url');
  return head + '.' + body + '.' + sig;
}
function jwtVerify(token, secret) {
  const [head, body, sig] = String(token).split('.');
  if (!head || !body || !sig) throw new Error('invalid token');
  const expected = crypto.createHmac('sha256', secret).update(head + '.' + body).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('invalid signature');
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (claims.exp && claims.exp < Math.floor(Date.now() / 1000)) throw new Error('token expired');
  return claims;
}
const jwtShim = { sign: jwtSign, verify: jwtVerify };

// Password hashing via PBKDF2-SHA256 (adapter-only; hashes created and
// checked by this same shim, demo seed included).
async function bcryptHash(password, rounds) {
  const iterations = 100000;
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(String(password), salt, iterations, 32, 'sha256');
  return `$agrinex$${iterations}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}
async function bcryptCompare(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts[1] !== 'agrinex') return false;
    const iterations = Number(parts[2]);
    const salt = Buffer.from(parts[3], 'base64url');
    const expected = Buffer.from(parts[4], 'base64url');
    const hash = crypto.pbkdf2Sync(String(password), salt, iterations, expected.length, 'sha256');
    return crypto.timingSafeEqual(hash, expected);
  } catch (_) { return false; }
}
const bcryptShim = { hash: bcryptHash, compare: bcryptCompare };

module.exports = { fsShim, pathShim, dotenvShim, jwtShim, bcryptShim };
