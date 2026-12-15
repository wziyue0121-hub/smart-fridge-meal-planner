import { scrypt, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const sessionLifetime = 60 * 60 * 24 * 14;
const cookieName = '__Host-fridge_session';
const passwordOptions = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const supportedKeys = new Set([
    'smart-fridge.inventory', 'smartFridge.expiryThresholdDays',
    'smartFridge.customRecipes', 'smartFridge.shoppingList',
]);
const commonHeaders = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

function json(data, status = 200, headers = {}) {
    return Response.json(data, { status, headers: { ...commonHeaders, ...headers } });
}

function fail(message, status) {
    return json({ error: message }, status);
}

function file(path, request) {
    const asset = assets[path];
    if (!asset) return new Response('Not found', { status: 404, headers: commonHeaders });
    const [mime, body] = asset;
    return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(body), ch => ch.charCodeAt(0)), {
        headers: { ...commonHeaders, 'Content-Type': mime },
    });
}

function randomHex(size) {
    return Buffer.from(crypto.getRandomValues(new Uint8Array(size))).toString('hex');
}

async function digest(value) {
    return Buffer.from(await crypto.subtle.digest('SHA-256', encoder.encode(value))).toString('hex');
}

function passwordHash(password, salt) {
    return new Promise((resolve, reject) => {
        scrypt(password, Buffer.from(salt, 'hex'), 32, passwordOptions, (error, result) => {
            if (error) reject(error);
            else resolve(result);
        });
    });
}

function sessionCookie(token, lifetime) {
    return cookieName + '=' + token + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + lifetime;
}

function getToken(req) {
    const items = (req.headers.get('Cookie') ?? '').split(';');
    return items.map(item => item.trim()).find(item => item.startsWith(cookieName + '='))
        ?.slice(cookieName.length + 1);
}

async function session(req, db) {
    const token = getToken(req);
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
    return db.prepare(
        'SELECT a.id, a.username, s.token_hash FROM sessions s JOIN accounts a ON a.id = s.account_id '
        + 'WHERE s.token_hash = ? AND s.expires_at > ?',
    ).bind(await digest(token), Date.now()).first();
}

class RequestError extends Error {
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}

async function readJson(req, limit) {
    if (!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type') ?? '')) {
        throw new RequestError('需要 JSON 请求。', 415);
    }
    if (!req.body || Number(req.headers.get('Content-Length')) > limit) {
        throw new RequestError('请求数据过大或为空。', 413);
    }
    const reader = req.body.getReader();
    const bytes = new Uint8Array(limit);
    let offset = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > limit) {
            await reader.cancel();
            throw new RequestError('请求数据过大。', 413);
        }
        bytes.set(value, offset);
        offset += value.length;
    }
    try {
        const data = JSON.parse(decoder.decode(bytes.subarray(0, offset)));
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
        return data;
    } catch {
        throw new RequestError('无法读取请求数据。', 400);
    }
}

function usernameOf(value) {
    return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
}

function validPassword(value) {
    return typeof value === 'string' && [...value].length >= 8 && encoder.encode(value).length <= 128;
}

async function allowAttempt(db, bucket, cutoff, limit) {
    const row = await db.prepare(
        'INSERT INTO auth_attempts (bucket, window_start, attempts) VALUES (?, ?, 1) '
        + 'ON CONFLICT(bucket) DO UPDATE SET '
        + 'attempts = CASE WHEN auth_attempts.window_start = excluded.window_start THEN auth_attempts.attempts + 1 ELSE 1 END, '
        + 'window_start = excluded.window_start RETURNING attempts',
    ).bind(bucket, cutoff).first();
    return row.attempts <= limit;
}

async function createSession(db, id) {
    const token = randomHex(32);
    await db.prepare('INSERT INTO sessions VALUES (?, ?, ?)')
        .bind(await digest(token), id, Date.now() + sessionLifetime * 1000).run();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token, sessionLifetime) });
}

async function authenticate(req, db, registering, ctx) {
    const data = await readJson(req, 2048);
    const username = usernameOf(data.username);
    if (!/^[\p{L}\p{N}_-]{3,24}$/u.test(username) || !validPassword(data.password)) {
        return fail(registering ? '用户名为 3–24 个字符，密码至少 8 个字符。' : '用户名或密码不正确。', 400);
    }
    const window = 15 * 60 * 1000;
    const cutoff = Math.floor(Date.now() / window) * window;
    const address = req.headers.get('CF-Connecting-IP') ?? 'unknown';
    const action = registering ? 'register:' : 'login:';
    if (!await allowAttempt(db, action + await digest(address), cutoff, registering ? 8 : 30)) {
        return fail('操作过于频繁，请稍后再试。', 429);
    }
    if (!registering && !await allowAttempt(db, 'account:' + await digest(username + '\u0000' + address), cutoff, 8)) {
        return fail('登录尝试过多，请稍后再试。', 429);
    }
    ctx.waitUntil(Promise.all([
        db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(Date.now()).run(),
        db.prepare('DELETE FROM auth_attempts WHERE window_start < ?').bind(cutoff - window).run(),
    ]).catch(() => {}));
    if (registering) {
        const salt = randomHex(16);
        const hash = await passwordHash(data.password, salt);
        const id = crypto.randomUUID();
        const result = await db.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?) ON CONFLICT(username) DO NOTHING')
            .bind(id, username, salt, hash.toString('hex')).run();
        if (!result.meta.changes) return fail('该用户名已被使用。', 409);
        return createSession(db, id);
    }

    const user = await db.prepare('SELECT id, salt, password_hash FROM accounts WHERE username = ?')
        .bind(username).first();
    const hash = await passwordHash(data.password, user?.salt ?? '00000000000000000000000000000000');
    const expected = Buffer.from(user?.password_hash ?? '0'.repeat(64), 'hex');
    if (!timingSafeEqual(hash, expected) || !user) return fail('用户名或密码不正确。', 401);
    return createSession(db, user.id);
}

function validState(data) {
    if (!Number.isSafeInteger(data.revision) || data.revision < 0) return false;
    const state = data.state;
    if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
    for (const [key, value] of Object.entries(state)) {
        if (!supportedKeys.has(key) || typeof value !== 'string') return false;
        try {
            const parsed = JSON.parse(value);
            if (key === 'smartFridge.expiryThresholdDays') {
                if (!Number.isInteger(parsed) || parsed < 0 || parsed > 30) return false;
            } else if (!Array.isArray(parsed) || parsed.length > 2000) return false;
        } catch {
            return false;
        }
    }
    return true;
}

const recipeEndpoint = 'https://api.deepseek.com/v1/chat/completions';
const recipeModel = 'deepseek-flash';

function deepSeekConnectionReason(error) {
    // Error messages sometimes carry request details. Record only a known category.
    const details = [error?.message, error?.cause?.code, error?.cause?.message].join(' ');
    if (/redirect/i.test(details)) return 'redirect_rejected';
    if (/egress|allowlist|not allowed|denied|forbidden|blocked/i.test(details)) return 'outbound_access_denied';
    if (/dns|ENOTFOUND|EAI_AGAIN|resolve hostname/i.test(details)) return 'dns_failed';
    if (/TLS|SSL|certificate/i.test(details)) return 'tls_failed';
    if (/ECONNRESET|socket hang up|connection reset/i.test(details)) return 'connection_reset';
    if (/ECONNREFUSED|connection refused/i.test(details)) return 'connection_refused';
    if (/timed out|ETIMEDOUT|CONNECT_TIMEOUT/i.test(details)) return 'connection_timeout';
    return 'fetch_rejected';
}

async function askRecipe(req, env, account) {
    const data = await readJson(req, 4096);
    if (data.consentVersion !== 1) return fail('请先同意将本次问题发送给 DeepSeek。', 403);
    const question = typeof data.question === 'string' ? data.question.trim() : '';
    if (!question || [...question].length > 400 || Object.keys(data).length !== 2) {
        return fail('请输入 1–400 字的菜谱问题。', 400);
    }
    const key = env.DEEPSEEK_API_KEY?.trim();
    if (!key) return fail('菜谱助手暂未启用。请联系站点管理员。', 503);

    // D1 counters remain shared across Workers. Store counts, never prompts.
    const window = 15 * 60 * 1000;
    const now = Date.now();
    const cutoff = Math.floor(now / window) * window;
    if (!await allowAttempt(env.DB, 'recipe:account:' + account.id, cutoff, 4) ||
        !await allowAttempt(env.DB, 'recipe:site', cutoff, 20)) {
        return json({ error: '提问次数已达上限，请稍后再试。' }, 429, {
            'Retry-After': String(Math.ceil((cutoff + window - now) / 1000)),
        });
    }

    // The outgoing body is constructed explicitly. Account and inventory fields never enter it.
    const signal = AbortSignal.timeout(20000);
    try {
        const response = await fetch(recipeEndpoint, {
            method: 'POST',
            redirect: 'manual',
            signal,
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
            body: JSON.stringify({
                model: recipeModel,
                thinking: { type: 'disabled' },
                max_tokens: 650,
                messages: [
                    { role: 'system', content: '你是 Smart Fridge 的菜谱助手。用中文简洁回答菜谱、烹饪与食材替换问题。给出用量与步骤。不要声称看到用户库存或账号。遇到过期、过敏或食用安全问题时，不保证具体食材安全。偏离主题时请用户改问菜谱问题。' },
                    { role: 'user', content: question },
                ],
            }),
        });
        if (!response.ok) {
            const status = response.status;
            // Log only the status code, without the request, key, or provider body.
            console.warn('Recipe assistant: DeepSeek HTTP', status);
            await response.body?.cancel().catch(() => {});
            if (status >= 300 && status < 400) return fail('DeepSeek 返回了重定向，请管理员核对服务地址。', 502);
            if (status === 401) return fail('DeepSeek 拒绝了 API 密钥，请管理员检查站点的机密变量。', 502);
            if (status === 402) return fail('DeepSeek API 余额不足，请管理员检查开放平台余额。', 502);
            if (status === 403) return fail('DeepSeek 拒绝了服务器的访问，请管理员检查 API 权限。', 502);
            if (status === 429) return fail('DeepSeek 当前访问量较大，请稍后再试。', 503);
            if ([400, 404, 422].includes(status)) return fail('DeepSeek 不接受当前模型或请求设置，请管理员检查。', 502);
            return fail('DeepSeek 暂时无法处理请求，请稍后再试。', 502);
        }
        const result = await response.json().catch(error => {
            if (signal.aborted) throw error;
            return null;
        });
        const answer = result?.choices?.[0]?.message?.content;
        if (typeof answer !== 'string' || !answer.trim()) {
            console.warn('Recipe assistant: no usable DeepSeek response');
            return fail('菜谱助手未收到有效回复，请重试。', 502);
        }
        console.info('Recipe assistant: DeepSeek reply received');
        return json({ answer: answer.trim() });
    } catch (error) {
        const reason = signal.aborted ? 'request_timeout' : deepSeekConnectionReason(error);
        console.warn('Recipe assistant: DeepSeek transport failure', reason);
        return signal.aborted
            ? fail('菜谱助手回复超时，请稍后再试。', 504)
            : fail('站点服务器无法连接 DeepSeek，请稍后再试。', 502);
    }
}

async function route(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === 'GET' || req.method === 'HEAD') {
        if (url.pathname === '/' || url.pathname === '/index.html') {
            const account = await session(req, env.DB);
            return file(account ? '/index.html' : '/login.html', req);
        }
        if (!url.pathname.startsWith('/api/')) {
            if (url.pathname === '/login.html') return Response.redirect(new URL('/', url), 302);
            return file(url.pathname, req);
        }
    }

    if (req.method !== 'GET' && req.headers.get('Origin') !== url.origin) {
        return fail('请求来源无效。', 403);
    }
    const db = env.DB;
    if (req.method === 'POST' && url.pathname === '/api/register') return authenticate(req, db, true, ctx);
    if (req.method === 'POST' && url.pathname === '/api/login') return authenticate(req, db, false, ctx);
    if (req.method === 'POST' && url.pathname === '/api/logout') {
        const account = await session(req, db);
        if (account) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(account.token_hash).run();
        return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
    }

    if (!['/api/state', '/api/account', '/api/recipe-assistant'].includes(url.pathname)) return fail('页面不存在。', 404);
    const account = await session(req, db);
    if (!account) return fail('请先登录。', 401);
    if (url.pathname === '/api/recipe-assistant' && req.method === 'POST') return askRecipe(req, env, account);
    if (url.pathname === '/api/account' && req.method === 'DELETE') {
        await db.batch([
            db.prepare('DELETE FROM sessions WHERE account_id = ?').bind(account.id),
            db.prepare('DELETE FROM account_state WHERE account_id = ?').bind(account.id),
            db.prepare('DELETE FROM accounts WHERE id = ?').bind(account.id),
        ]);
        return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
    }
    if (url.pathname === '/api/state' && req.method === 'GET') {
        const row = await db.prepare('SELECT revision, contents FROM account_state WHERE account_id = ?')
            .bind(account.id).first();
        return json({ username: account.username, revision: row?.revision ?? 0, state: JSON.parse(row?.contents ?? '{}') });
    }
    if (url.pathname === '/api/state' && req.method === 'PUT') {
        const data = await readJson(req, 250000);
        if (!validState(data)) return fail('库存数据无效。', 400);
        const contents = JSON.stringify(data.state);
        const statement = data.revision === 0
            ? db.prepare('INSERT INTO account_state VALUES (?, 1, ?) ON CONFLICT(account_id) DO NOTHING')
                .bind(account.id, contents)
            : db.prepare('UPDATE account_state SET revision = revision + 1, contents = ? WHERE account_id = ? AND revision = ?')
                .bind(contents, account.id, data.revision);
        const result = await statement.run();
        return result.meta.changes ? json({ revision: data.revision + 1 }) : fail('其他设备已更新，请重新打开页面。', 409);
    }
    return fail('不支持的操作。', 405);
}

export default {
    async fetch(req, env, ctx) {
        try {
            return await route(req, env, ctx);
        } catch (error) {
            if (error instanceof RequestError) return fail(error.message, error.status);
            console.error(error.name, error.message);
            return fail('服务暂时无法处理请求，请稍后重试。', 500);
        }
    }
};
