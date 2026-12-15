// Test the deployed Worker bundle with an isolated database and a fake provider.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../drizzle/0000_accounts.sql', import.meta.url), 'utf8'));
const token = 'a'.repeat(64);
const digest = createHash('sha256').update(token).digest('hex');
db.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?)').run('one', 'private-username', '', '');
db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest, 'one', Date.now() + 120000);
const privateStock = JSON.stringify({ 'smart-fridge.inventory': JSON.stringify(['private-inventory']) });
db.prepare('INSERT INTO account_state VALUES (?, ?, ?)').run('one', 7, privateStock);

const binding = {
    prepare(sql) {
        return {
            bind(...args) {
                return { first: async () => db.prepare(sql).get(...args) };
            },
        };
    },
};
const env = { DB: binding, DEEPSEEK_API_KEY: 'fake-test-key' };
const origin = 'https://local.example';
const requests = [];
let mode = 'success';
const originalFetch = globalThis.fetch;
const originalTimeout = AbortSignal.timeout;
globalThis.fetch = async (url, options) => {
    requests.push([url, options]);
    if (typeof mode === 'number') return new Response('private upstream error', { status: mode });
    if (mode === 'network') throw new TypeError('Cloudflare outbound connection not allowed fake-test-key');
    if (mode === 'quota') return new Response(null, { status: 429 });
    if (mode === 'timeout') {
        const hold = setTimeout(() => {}, 100);
        try {
            await new Promise((_, reject) => options.signal.addEventListener('abort',
                () => reject(options.signal.reason), { once: true }));
        } finally { clearTimeout(hold); }
    }
    return Response.json({ choices: [{ message: { content: '番茄炒蛋' } }] });
};

function call(path, { method = 'POST', body, authenticated = true, requestOrigin = origin, config = env } = {}) {
    const headers = { Origin: requestOrigin, 'Content-Type': 'application/json' };
    if (authenticated) headers.Cookie = '__Host-fridge_session=' + token;
    return worker.fetch(new Request(origin + path, { method, headers, body: body && JSON.stringify(body) }), config, {});
}
const ask = options => call('/api/recipe-assistant', options);
const body = { question: '番茄和鸡蛋怎么搭配？', consentVersion: 1 };
const quota = () => db.prepare('SELECT COUNT(*) AS n FROM auth_attempts').get().n;

try {
    assert.equal((await ask({ body, authenticated: false })).status, 401);
    assert.equal((await ask({ body, requestOrigin: 'https://other.example' })).status, 403);
    assert.equal((await ask({ body: { question: body.question } })).status, 403);
    assert.equal((await ask({ body: { ...body, question: '🍅'.repeat(401) } })).status, 400);
    assert.equal((await ask({ body: { ...body, inventory: ['private'] } })).status, 400);
    assert.equal((await ask({ body, config: { DB: binding } })).status, 503);
    assert.equal(requests.length, 0);
    assert.equal(quota(), 0);

    const result = await ask({ body });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await result.json(), { answer: '番茄炒蛋' });
    assert.equal(requests[0][0], 'https://api.deepseek.com/v1/chat/completions');
    assert.deepEqual(Object.keys(requests[0][1].headers).sort(), ['Authorization', 'Content-Type']);
    assert.equal(requests[0][1].redirect, 'manual');
    const outgoing = JSON.parse(requests[0][1].body);
    assert.equal(outgoing.model, 'deepseek-flash');
    assert.deepEqual(outgoing.messages.filter(message => message.role === 'user'), [{ role:'user', content:body.question }]);
    assert.doesNotMatch(JSON.stringify(outgoing), /private-|fake-test-key/);

    mode = 401;
    const rejected = await ask({ body });
    assert.equal(rejected.status, 502);
    const rejectedBody = await rejected.text();
    assert.match(rejectedBody, /拒绝了 API 密钥/);
    assert.doesNotMatch(rejectedBody, /private upstream|fake-test-key/);
    mode = 'quota';
    assert.equal((await ask({ body })).status, 503);
    mode = 'timeout';
    AbortSignal.timeout = () => originalTimeout(10);
    assert.equal((await ask({ body })).status, 504);
    const blocked = await ask({ body });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('Retry-After')) > 0);
    assert.equal(requests.length, 4);

    db.prepare('UPDATE auth_attempts SET attempts = 20 WHERE bucket = ?').run('recipe:site');
    db.prepare('DELETE FROM auth_attempts WHERE bucket = ?').run('recipe:account:one');
    assert.equal((await ask({ body })).status, 429);
    assert.equal(requests.length, 4);
    db.prepare('DELETE FROM auth_attempts').run();
    for (const [upstream, notice] of [[307, /重定向/], [402, /余额不足/], [403, /拒绝了服务器/], [404, /模型或请求设置/]]) {
        mode = upstream;
        const failed = await ask({ body });
        assert.equal(failed.status, 502);
        assert.match((await failed.json()).error, notice);
    }
    db.prepare('DELETE FROM auth_attempts').run();
    mode = 'network';
    const log = [];
    const warn = console.warn;
    console.warn = (...args) => log.push(args);
    try {
        const transport = await ask({ body });
        assert.equal(transport.status, 502);
        assert.match((await transport.json()).error, /服务器无法连接/);
        assert.deepEqual(log, [['Recipe assistant: DeepSeek transport failure', 'outbound_access_denied']]);
    } finally {
        console.warn = warn;
    }
    const saved = await call('/api/state', { method: 'GET' });
    assert.deepEqual(await saved.json(), { username:'private-username', revision:7, state:JSON.parse(privateStock) });
    const accountPage = await call('/', { method:'GET' });
    assert.match(await accountPage.text(), /id="assistant-consent"/);
    const login = await call('/', { method:'GET', authenticated:false });
    assert.doesNotMatch(await login.text(), /id="assistant-consent"/);
    for (const asset of ['/app.webmanifest', '/sw.js', '/icon-192.png', '/recipe-assistant.js']) {
        assert.equal((await call(asset, { method:'GET', authenticated:false })).status, 200);
    }
    console.log('Recipe assistant, privacy, quota, timeout, account state and PWA asset checks passed.');
} finally {
    globalThis.fetch = originalFetch;
    AbortSignal.timeout = originalTimeout;
    db.close();
}
