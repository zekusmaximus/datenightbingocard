// Checks the /api functions (the same code Vercel runs) through the local test server.
//
//   node --test e2e/api.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.API_TEST_PORT ?? 4391);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const CODE = 'u7c3-j849-jedy-m2dd';
let server;

before(async () => {
  // The API tests need no built app; an empty directory is enough to serve from.
  const dir = join(here, '.state', 'empty-site');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>test</title>');
  server = spawn(process.execPath, [join(here, 'serve.mjs'), '--dir', dir, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), 20000);
    server.stdout.on('data', (d) => {
      if (String(d).includes('serving')) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
});

after(() => server?.kill());

const sameOrigin = { 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' };

test('remembers a card in a server-set, script-proof cookie and gives it back', async () => {
  const empty = await fetch(`${ORIGIN}/api/session`);
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { code: null, persona: null });
  assert.equal(empty.headers.get('cache-control'), 'no-store');

  const set = await fetch(`${ORIGIN}/api/session`, { method: 'POST', headers: sameOrigin, body: JSON.stringify({ code: ' U7C3 J849 JEDY M2DD ', persona: 'a' }) });
  assert.equal(set.status, 200);
  assert.deepEqual(await set.json(), { code: CODE, persona: 'a' });
  const cookie = set.headers.get('set-cookie');
  assert.match(cookie, /^datebingo_card=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\/api/);
  assert.match(cookie, /Max-Age=34560000/);
  assert.doesNotMatch(cookie, /Secure/, 'plain http in tests: no Secure flag');

  const back = await fetch(`${ORIGIN}/api/session`, { headers: { Cookie: cookie.split(';')[0] } });
  assert.deepEqual(await back.json(), { code: CODE, persona: 'a' });
});

test('marks the cookie Secure behind https', async () => {
  const set = await fetch(`${ORIGIN}/api/session`, {
    method: 'POST',
    headers: { ...sameOrigin, 'X-Forwarded-Proto': 'https' },
    body: JSON.stringify({ code: CODE }),
  });
  assert.match(set.headers.get('set-cookie'), /Secure/);
  assert.deepEqual(await set.json(), { code: CODE, persona: null });
});

test('refuses writes from other sites, wrong content types and things that are not codes', async () => {
  const crossSite = await fetch(`${ORIGIN}/api/session`, {
    method: 'POST',
    headers: { 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: CODE }),
  });
  assert.equal(crossSite.status, 403);
  assert.equal(crossSite.headers.get('set-cookie'), null);

  const foreignOrigin = await fetch(`${ORIGIN}/api/session`, {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: CODE }),
  });
  assert.equal(foreignOrigin.status, 403);

  const ownOrigin = await fetch(`${ORIGIN}/api/session`, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: CODE }),
  });
  assert.equal(ownOrigin.status, 200, 'browsers without Sec-Fetch-Site still work from the same origin');

  const form = await fetch(`${ORIGIN}/api/session`, {
    method: 'POST',
    headers: { 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `code=${CODE}`,
  });
  assert.equal(form.status, 415);

  const junk = await fetch(`${ORIGIN}/api/session`, { method: 'POST', headers: sameOrigin, body: JSON.stringify({ code: 'not-a-code' }) });
  assert.equal(junk.status, 400);
  for (const body of ['{', 'null', '7', '{"code":7}', '{}']) {
    const broken = await fetch(`${ORIGIN}/api/session`, { method: 'POST', headers: sameOrigin, body });
    assert.equal(broken.status, 400, body);
  }
  const put = await fetch(`${ORIGIN}/api/session`, { method: 'PUT', headers: sameOrigin, body: '{}' });
  assert.equal(put.status, 405);
});

test('ignores a tampered cookie and forgets on request', async () => {
  const tampered = await fetch(`${ORIGIN}/api/session`, { headers: { Cookie: 'datebingo_card=v9.whatever.a' } });
  assert.deepEqual(await tampered.json(), { code: null, persona: null });
  const badCode = await fetch(`${ORIGIN}/api/session`, { headers: { Cookie: 'datebingo_card=v1.<script>.a' } });
  assert.deepEqual(await badCode.json(), { code: null, persona: null });
  const badEscape = await fetch(`${ORIGIN}/api/session`, { headers: { Cookie: 'datebingo_card=%E0%A4%A' } });
  assert.deepEqual(await badEscape.json(), { code: null, persona: null });

  const forget = await fetch(`${ORIGIN}/api/session`, { method: 'DELETE', headers: { 'Sec-Fetch-Site': 'same-origin' } });
  assert.equal(forget.status, 200);
  assert.match(forget.headers.get('set-cookie'), /Max-Age=0/);
  const crossForget = await fetch(`${ORIGIN}/api/session`, { method: 'DELETE', headers: { 'Sec-Fetch-Site': 'cross-site' } });
  assert.equal(crossForget.status, 403);
});

test('serves an install manifest whose start URL carries the code', async () => {
  const plain = await fetch(`${ORIGIN}/api/manifest`);
  assert.match(plain.headers.get('content-type'), /application\/manifest\+json/);
  const base = await plain.json();
  assert.equal(base.start_url, '/');
  assert.equal(base.display, 'standalone');
  assert.equal(base.icons.length, 3);

  const withCode = await (await fetch(`${ORIGIN}/api/manifest?j=${CODE.toUpperCase()}`)).json();
  assert.equal(withCode.start_url, `/?j=${CODE}`);
  const withJunk = await (await fetch(`${ORIGIN}/api/manifest?j=<script>`)).json();
  assert.equal(withJunk.start_url, '/', 'only a well-formed code is ever echoed back');
});

test('keep-alive says so plainly when it has no database settings', async () => {
  const res = await fetch(`${ORIGIN}/api/keepalive`);
  // The test server runs without Supabase settings in its environment.
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /VITE_SUPABASE_URL/);
});

test('unknown api paths are 404s, not the app', async () => {
  const res = await fetch(`${ORIGIN}/api/nope`);
  assert.equal(res.status, 404);
});
