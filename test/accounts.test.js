import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccountApi } from '../account-api.js';

test('account sessions control shared data, reject stale writes and isolate accounts', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'fridge-account-test-'));
  const api = createAccountApi(directory);
  const server = createServer((req, res) => api(req, res, req.url));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    api.close();
    await rm(directory, { recursive: true, force: true });
  });

  const base = 'http://127.0.0.1:' + server.address().port;
  function send(path, { method = 'GET', cookie, body, clientHeader = true } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (body) {
      headers['Content-Type'] = 'application/json';
      if (clientHeader) headers['X-Fridge-Request'] = '1';
    }
    return fetch(base + '/api/' + path, { method, headers, body: JSON.stringify(body) });
  }

  async function auth(path, username, password = 'test-password-2026') {
    const response = await send(path, { method: 'POST', body: { username, password } });
    return { status: response.status, cookie: response.headers.get('set-cookie') };
  }

  const a = await auth('register', 'first');
  assert.equal(a.status, 201);
  assert.match(a.cookie, /HttpOnly; SameSite=Lax/);
  assert.equal((await auth('register', 'FIRST')).status, 409);
  assert.equal((await auth('login', 'first', 'incorrect-passphrase')).status, 401);
  const secondDevice = await auth('login', 'first');
  assert.equal(secondDevice.status, 200);
  const b = await auth('register', 'second');
  assert.equal(b.status, 201);
  const cookieA = a.cookie.split(';')[0];
  const cookieB = b.cookie.split(';')[0];
  const mobile = secondDevice.cookie.split(';')[0];

  const state = {
    'smart-fridge.inventory': JSON.stringify([{ id: '1', ingredientId: 'egg', unit: 'pcs', quantity: 4, expiryDate: '2099-01-01' }]),
    'smartFridge.expiryThresholdDays': '3',
    'smartFridge.customRecipes': '[]',
    'smartFridge.shoppingList': '[]',
  };
  const body = { username: 'first', revision: 0, state };
  const save = (cookie, payload = body) => send('state', { method: 'PUT', cookie, body: payload });
  assert.equal((await save(undefined)).status, 401);
  assert.equal((await send('state', { method: 'PUT', cookie: cookieA, body, clientHeader: false })).status, 415);
  assert.equal((await save(cookieA)).status, 200);
  assert.deepEqual(await (await send('session', { cookie: mobile })).json(), { username: 'first', state, revision: 1 });
  assert.deepEqual((await (await send('session', { cookie: cookieB })).json()).state, {});
  assert.equal((await save(cookieB)).status, 401);
  assert.equal((await save(mobile)).status, 409);
  assert.equal((await save(mobile, { ...body, revision: 1, state: {} })).status, 200);
  assert.deepEqual((await (await send('session', { cookie: cookieA })).json()).state, {});
  assert.equal((await send('logout', { method: 'POST', cookie: cookieA, body: { username: 'first' } })).status, 200);
  assert.deepEqual(await (await send('session', { cookie: cookieA })).json(), { username: null });
  assert.equal((await (await send('session', { cookie: mobile })).json()).username, 'first');
});
