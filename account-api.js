// Account storage and session handling stay on the server.
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { accountKeys } from './storage.js';

const derive = promisify(scrypt);
const cookieName = 'fridge_session';
const sessionSeconds = 7 * 24 * 60 * 60;
const maxBody = 1024 * 1024;
const dummySalt = randomBytes(16).toString('hex');
const dummyHash = Buffer.alloc(64);
const secure = process.env.COOKIE_SECURE === '1';
const hashToken = token => createHash('sha256').update(token).digest('hex');

function send(response, status, value, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  }).end(JSON.stringify(value));
}

function cookie(token, seconds) {
  return cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + seconds +
    (secure ? '; Secure' : '');
}

function tokenFrom(request) {
  const entry = request.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookieName + '='));
  const token = entry?.slice(cookieName.length + 1) || '';
  return /^[0-9a-f]{64}$/.test(token) ? hashToken(token) : '';
}

async function readJson(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBody) {
      request.resume();
      throw Object.assign(new Error('数据过大。'), { status: 413 });
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw Object.assign(new Error('数据格式无效。'), { status: 400 });
  }
}

function validState(state) {
  return state && typeof state === 'object' && !Array.isArray(state) &&
    Object.entries(state).every(([key, value]) => {
      if (!accountKeys.includes(key) || typeof value !== 'string') return false;
      if (key === 'smartFridge.expiryThresholdDays') return /^(?:[0-9]|[12][0-9]|30)$/.test(value);
      try {
        return Array.isArray(JSON.parse(value));
      } catch {
        return false;
      }
    });
}

export function createAccountApi(dataDir) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(resolve(dataDir, 'fridge.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (
      username TEXT PRIMARY KEY,
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT '{}',
      revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      username TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
  `);
  const account = db.prepare('SELECT salt, password_hash FROM accounts WHERE username = ?');
  const add = db.prepare('INSERT OR IGNORE INTO accounts(username, salt, password_hash) VALUES (?, ?, ?)');
  const findSession = db.prepare(`
    SELECT a.username, a.state, a.revision
    FROM accounts a JOIN sessions s ON s.username = a.username
    WHERE s.token = ? AND s.expires > ?
  `);
  const prune = db.prepare('DELETE FROM sessions WHERE expires <= ?');
  const revoke = db.prepare('DELETE FROM sessions WHERE token = ?');
  const issue = db.prepare('INSERT INTO sessions VALUES (?, ?, ?)');
  const update = db.prepare('UPDATE accounts SET state = ?, revision = revision + 1 WHERE username = ? AND revision = ?');
  const attempts = new Map();
  let activeDerivations = 0;

  function allowAttempt(address, name, now) {
    for (const [key, limit] of attempts) {
      if (limit.until <= now) attempts.delete(key);
    }
    const keys = [['ip:' + address, 60], ['user:' + name, 10]];
    if (keys.some(([key, cap]) => (attempts.get(key)?.count ?? 0) >= cap) ||
        attempts.size >= 10000 || activeDerivations >= 3) return false;
    for (const [key] of keys) {
      const limit = attempts.get(key) ?? { count: 0, until: now + 600 };
      limit.count++;
      attempts.set(key, limit);
    }
    return true;
  }

  async function authenticate(request, response, path, body, now) {
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const registering = path === '/api/register';
    if (!/^[a-z0-9_]{3,24}$/.test(username) || password.length < 12 || password.length > 128) {
      return send(response, 400, { message: '用户名需为 3–24 位字母、数字或下划线，密码需为 12–128 位。' });
    }
    if (!allowAttempt(request.socket.remoteAddress, username, now)) {
      return send(response, 429, { message: '尝试次数过多，请稍后再试。' }, { 'Retry-After': '600' });
    }
    const row = registering ? null : account.get(username);
    const salt = registering ? randomBytes(16).toString('hex') : row?.salt ?? dummySalt;
    activeDerivations++;
    let derived;
    try {
      derived = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
    } finally {
      activeDerivations--;
    }
    if (registering) {
      if (add.run(username, salt, derived.toString('hex')).changes === 0) {
        return send(response, 409, { message: '该用户名已被使用。' });
      }
    } else if (!timingSafeEqual(derived, row ? Buffer.from(row.password_hash, 'hex') : dummyHash) || !row) {
      return send(response, 401, { message: '用户名或密码不正确。' });
    }
    attempts.delete('user:' + username);
    const token = randomBytes(32).toString('hex');
    prune.run(now);
    revoke.run(tokenFrom(request));
    issue.run(hashToken(token), username, now + sessionSeconds);
    return send(response, registering ? 201 : 200, { username }, { 'Set-Cookie': cookie(token, sessionSeconds) });
  }

  const handleRequest = async (request, response, path) => {
    try {
      const method = request.method;
      const now = Math.floor(Date.now() / 1000);
      if (path === '/api/session' && method === 'GET') {
        const current = findSession.get(tokenFrom(request), now);
        return send(response, 200, current
          ? { username: current.username, state: JSON.parse(current.state), revision: current.revision }
          : { username: null });
      }
      const allowed = new Map([
        ['/api/register', 'POST'], ['/api/login', 'POST'], ['/api/logout', 'POST'], ['/api/state', 'PUT'],
      ]);
      if (!allowed.has(path)) return send(response, 404, { message: '接口不存在。' });
      if (method !== allowed.get(path)) return send(response, 405, { message: '请求方法无效。' }, { Allow: allowed.get(path) });
      // The custom header requires a CORS preflight from other origins, which this server does not grant.
      if (request.headers['x-fridge-request'] !== '1' ||
          request.headers['content-type']?.split(';')[0] !== 'application/json') {
        return send(response, 415, { message: '请从 Smart Fridge 页面提交。' });
      }
      const body = await readJson(request);
      if (path === '/api/register' || path === '/api/login') return await authenticate(request, response, path, body, now);
      const current = findSession.get(tokenFrom(request), now);
      if (!current || body.username !== current.username) {
        return send(response, 401, { message: '登录已变化，请重新打开页面。' });
      }
      if (path === '/api/logout') {
        revoke.run(tokenFrom(request));
        return send(response, 200, {}, { 'Set-Cookie': cookie('', 0) });
      }
      if (!Number.isSafeInteger(body.revision) || !validState(body.state)) {
        return send(response, 400, { message: '保存的数据格式无效。' });
      }
      if (update.run(JSON.stringify(body.state), current.username, body.revision).changes === 0) {
        return send(response, 409, { message: '另一设备已更新数据，请重新加载后再修改。' });
      }
      return send(response, 200, { revision: body.revision + 1 });
    } catch (error) {
      if (!error.status) console.error('Account request failed:', error.code ?? error.name);
      if (!response.destroyed) send(response, error.status || 500, { message: error.status ? error.message : '服务器暂时无法处理请求。' });
    }
  };
  handleRequest.close = () => db.close();
  return handleRequest;
}
