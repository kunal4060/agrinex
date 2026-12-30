// Bundle original AgriNex code + adapter shims into one Worker module.
const esbuild = require('/home/hatch/workspace/shinjuku-yakitori-review/noren-logo/full-site/node_modules/esbuild');
const path = require('path');

const here = __dirname;
const alias = {
  'express': path.join(here, 'src/express-shim.js'),
  'dotenv': path.join(here, 'src/dotenv-shim.js'),
  'jsonwebtoken': path.join(here, 'src/jwt-shim.js'),
  'bcryptjs': path.join(here, 'src/bcrypt-shim.js'),
  'fs': path.join(here, 'src/fs-shim.js'),
  'path': path.join(here, 'src/path-shim.js'),
  'crypto': 'node:crypto'
};
const plugin = {
  name: 'agrinex-adapter',
  setup(build) {
    build.onResolve({ filter: /.*/ }, (args) => {
      if (alias[args.path]) {
        return alias[args.path].startsWith('node:')
          ? { path: alias[args.path], external: true }
          : { path: alias[args.path] };
      }
      if (/lib\/store$/.test(args.path)) return { path: path.join(here, 'src/store-d1.js') };
      if (/lib\/payments$/.test(args.path)) return { path: path.join(here, 'src/payments-adapter.js') };
      return null;
    });
  }
};

esbuild.build({
  entryPoints: [path.join(here, 'src/worker.mjs')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'es2022',
  outfile: path.join(here, 'dist/worker.js'),
  plugins: [plugin],
  define: { __dirname: '"/agrinex"', __filename: '"/agrinex/server.js"' },
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire('file:///worker.js');" },
  logLevel: 'info'
}).catch(() => process.exit(1));
