// A small production-like server for end-to-end runs: serves a built app with SPA
// fallback and the /api functions, the way Vercel does.
//
//   node e2e/serve.mjs --dir dist --port 4173
//
// GET /__switch?dir=<path> swaps the served build (used to rehearse an app update).
import http from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
let dir = resolve(args.dir ?? join(root, 'dist'));
const port = Number(args.port ?? 4173);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
};

const apiOut = join(here, '.state', 'api');
await mkdir(apiOut, { recursive: true });
const apiNames = ['session', 'manifest', 'keepalive'].filter((n) => existsSync(join(root, 'api', `${n}.ts`)));
if (apiNames.length) {
  await build({
    entryPoints: apiNames.map((n) => join(root, 'api', `${n}.ts`)),
    outdir: apiOut, bundle: true, platform: 'node', format: 'esm', outExtension: { '.js': '.mjs' }, logLevel: 'silent',
  });
}
const handlers = {};
for (const n of apiNames) handlers[n] = (await import(pathToFileURL(join(apiOut, `${n}.mjs`)).href + `?t=${Date.now()}`)).default;

async function serveApi(name, req, res, url) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const response = await handlers[name].fetch(new Request(url, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined }));
  res.statusCode = response.status;
  response.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    if (url.pathname === '/__switch') {
      dir = resolve(url.searchParams.get('dir'));
      res.end(`serving ${dir}`);
      return;
    }
    const api = /^\/api\/([a-z][a-z0-9-]*)$/.exec(url.pathname);
    if (api && handlers[api[1]]) return await serveApi(api[1], req, res, url);
    if (url.pathname.startsWith('/api/')) {
      res.statusCode = 404;
      return res.end('Not found');
    }

    let file = join(dir, decodeURIComponent(url.pathname));
    if (!file.startsWith(dir)) {
      res.statusCode = 403;
      return res.end('Forbidden');
    }
    let info = await stat(file).catch(() => null);
    if (info?.isDirectory()) {
      file = join(file, 'index.html');
      info = await stat(file).catch(() => null);
    }
    if (!info) {
      // SPA fallback for routes; a missing asset stays a 404.
      if (extname(url.pathname)) {
        res.statusCode = 404;
        return res.end('Not found');
      }
      file = join(dir, 'index.html');
    }
    const ext = extname(file);
    res.setHeader('Content-Type', TYPES[ext] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate');
    res.end(await readFile(file));
  } catch (error) {
    res.statusCode = 500;
    res.end(String(error?.stack ?? error));
  }
});
server.listen(port, '127.0.0.1', () => console.log(`serving ${dir} on http://127.0.0.1:${port}`));
