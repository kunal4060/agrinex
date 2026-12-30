// Minimal Express-compatible shim for Cloudflare Workers.
// Adapter layer only: original AgriNex server.js runs unchanged on top of it.
function matchPath(pattern, path) {
  const p = pattern.split('/').filter(Boolean);
  const a = path.split('/').filter(Boolean);
  if (p.length !== a.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

class Res {
  constructor(ctx) { this.ctx = ctx; this.statusCode = 200; this.headers = {}; this.done = false; }
  setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; }
  status(code) { this.statusCode = code; return this; }
  json(obj) {
    this.headers['content-type'] = 'application/json; charset=utf-8';
    this.ctx.response = new Response(JSON.stringify(obj), { status: this.statusCode, headers: this.headers });
    this.done = true; return this;
  }
  send(body) {
    this.ctx.response = new Response(body, { status: this.statusCode, headers: this.headers });
    this.done = true; return this;
  }
  async sendFile(file) {
    const name = String(file).split('/').pop();
    const assetRes = await this.ctx.env.ASSETS.fetch(new Request(new URL('/' + name, this.ctx.request.url)));
    const headers = { ...this.headers };
    const ct = assetRes.headers.get('content-type'); if (ct) headers['content-type'] = ct;
    this.ctx.response = new Response(assetRes.body, { status: this.statusCode, headers });
    this.done = true; return this;
  }
}

function createApp() {
  const stack = [];
  const app = {
    disable() {},
    use(...args) {
      let path = null, fns = args;
      if (typeof args[0] === 'string') { path = args[0]; fns = args.slice(1); }
      for (const fn of fns.flat()) stack.push({ kind: 'mw', path, fn });
      return app;
    },
    listen() { throw new Error('listen() is not used in the Worker adapter'); },
    async handle(request, env) {
      const url = new URL(request.url);
      let body = {};
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
        const text = await request.text();
        if (text) { try { body = JSON.parse(text); } catch (_) { body = {}; } }
      }
      const headers = {};
      request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
      const req = {
        method: request.method, path: url.pathname, url: url.pathname + url.search,
        query: Object.fromEntries(url.searchParams), headers, body, params: {},
        ip: headers['cf-connecting-ip'] || 'worker'
      };
      const ctx = { request, env, response: null };
      const res = new Res(ctx);
      let idx = 0;
      const run = async (err) => {
        while (idx < stack.length && !res.done) {
          const layer = stack[idx++];
          if (err) {
            if (layer.kind === 'mw' && layer.fn.length === 4) {
              await new Promise((resolve) => {
                let settled = false;
                const next = (e) => { if (!settled) { settled = true; run(e || err).then(resolve); } };
                Promise.resolve(layer.fn(err, req, res, next)).then(() => { if (!settled) { settled = true; resolve(); } })
                  .catch((e) => { if (!settled) { settled = true; run(e).then(resolve); } });
              });
              return;
            }
            continue;
          }
          if (layer.kind === 'route') {
            if (layer.method !== req.method) continue;
            const params = matchPath(layer.path, req.path);
            if (!params) continue;
            req.params = params;
            for (const fn of layer.fns) {
              if (res.done) break;
              let nextCalled = false, nextErr = null;
              try { await fn(req, res, (e) => { nextCalled = true; nextErr = e || null; }); }
              catch (e) { await run(e); return; }
              if (nextErr) { await run(nextErr); return; }
              if (!nextCalled && !res.done) return; // handler finished without next
            }
            return;
          }
          // middleware
          if (layer.fn.length === 4) continue;
          if (layer.path && !req.path.startsWith(layer.path)) continue;
          const before = idx;
          await invoke(layer.fn, req, res, run);
          if (idx !== before) return; // next() advanced the chain
          if (res.done) return;
          // middleware that neither responded nor called next: stop (express semantics)
          return;
        }
      };
      const invoke = async (fn, rq, rs, nextRun) => {
        let nextCalled = false, nextErr = null;
        const next = (e) => { nextCalled = true; nextErr = e || null; };
        try { await fn(rq, rs, next); }
        catch (e) { await nextRun(e); return; }
        if (nextCalled && !rs.done) await nextRun(nextErr);
      };
      try { await run(null); }
      catch (e) {
        console.error('[adapter]', e);
        if (!ctx.response) ctx.response = Response.json({ message: 'Something went wrong. Please try again.' }, { status: 500 });
      }
      if (!ctx.response) ctx.response = Response.json({ message: 'Not found.' }, { status: 404 });
      return ctx.response;
    }
  };
  for (const method of ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']) {
    app[method.toLowerCase()] = (path, ...fns) => { stack.push({ kind: 'route', method, path, fns: fns.flat() }); return app; };
  }
  return app;
}

function json() { return (req, res, next) => next(); }
function staticMiddleware() {
  return async (req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    const assetRes = await res.ctx.env.ASSETS.fetch(new Request(new URL(req.path, res.ctx.request.url)));
    if (assetRes.status === 200) {
      const headers = { ...res.headers };
      const ct = assetRes.headers.get('content-type'); if (ct) headers['content-type'] = ct;
      headers['cache-control'] = 'public, max-age=3600';
      res.ctx.response = new Response(assetRes.body, { status: 200, headers });
      res.done = true; return;
    }
    next();
  };
}
createApp.json = json;
createApp.static = staticMiddleware;
createApp.urlencoded = json;
module.exports = createApp;
