import { accountKeys, useAccountStorage } from './storage.js';

const byId = id => document.getElementById(id);
const app = byId('fridge-app');
const panel = byId('account-panel');
const form = byId('account-form');
const message = byId('account-message');

async function request(path, method = 'GET', body) {
  const options = { method, cache: 'no-store' };
  if (body) {
    options.headers = { 'Content-Type': 'application/json', 'X-Fridge-Request': '1' };
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch('./api/' + path, options);
  } catch {
    throw new Error('无法连接服务器，请检查网络后重试。');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw Object.assign(new Error(data?.message || '请用 npm start 启动账号版，再打开服务网址。'),
      { status: response.status });
  }
  return data;
}

async function openAccount({ username, state, revision }) {
  const status = byId('sync-status');
  const retry = byId('sync-retry');
  const refresh = byId('sync-refresh');
  const logout = byId('logout');
  const data = new Map(Object.entries(state));
  let dirty = false;
  let pending;
  let failure;

  function show(text, canRetry = false) {
    status.textContent = text;
    retry.hidden = !canRetry;
  }

  async function flush() {
    if (pending) return pending;
    if (!dirty || failure) return;
    pending = (async () => {
      while (dirty) {
        dirty = false;
        show('正在同步…');
        try {
          const saved = await request('state', 'PUT', { username, state: Object.fromEntries(data), revision });
          revision = saved.revision;
        } catch (error) {
          dirty = true;
          failure = error;
          show(error.status === 409 || error.status === 401 ? error.message :
            '尚未同步，当前改动只在本页。' + error.message,
          error.status !== 409 && error.status !== 401);
          return;
        }
      }
      show('已同步');
    })().finally(() => { pending = undefined; });
    return pending;
  }

  function change(key, value) {
    if (!accountKeys.includes(key)) return;
    if ((data.get(key) ?? null) === value) return;
    if (value === null) data.delete(key);
    else data.set(key, value);
    dirty = true;
    if (!failure) queueMicrotask(flush);
  }

  useAccountStorage({
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => change(key, String(value)),
    removeItem: key => change(key, null),
  });

  retry.onclick = () => {
    failure = undefined;
    void flush();
  };
  window.addEventListener('beforeunload', event => {
    if (dirty || pending) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  async function leave(logOut) {
    if (pending) await pending;
    if (dirty && !window.confirm('当前有尚未同步的改动。继续将放弃这些改动，是否继续？')) return;
    if (logOut) {
      try {
        await request('logout', 'POST', { username });
      } catch (error) {
        if (error.status !== 401) {
          show(error.message, Boolean(failure && ![401, 409].includes(failure.status)));
          return;
        }
      }
    }
    dirty = false;
    location.reload();
  }

  refresh.onclick = () => void leave(false);
  logout.onclick = () => void leave(true);
  byId('account-name').textContent = username;
  byId('account-toolbar').hidden = false;
  byId('storage-label').textContent = 'Smart Fridge · Group 13 · 数据按账号保存';
  panel.hidden = true;
  app.hidden = false;
  show('已同步');
  await import('./app.js');
}

function showLogin() {
  panel.hidden = false;
  const username = byId('login-username');
  const password = byId('login-password');
  const toggle = byId('toggle-register');
  const submit = byId('login-submit');
  let registering = false;

  toggle.onclick = () => {
    registering = !registering;
    byId('account-heading').textContent = registering ? '创建账号' : '登录 Smart Fridge';
    submit.textContent = registering ? '创建账号' : '登录';
    toggle.textContent = registering ? '已有账号？返回登录' : '还没有账号？注册';
    password.autocomplete = registering ? 'new-password' : 'current-password';
    message.textContent = '';
    password.value = '';
  };

  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = toggle.disabled = true;
    message.textContent = registering ? '正在创建账号…' : '正在登录…';
    try {
      await request(registering ? 'register' : 'login', 'POST',
        { username: username.value, password: password.value });
      password.value = '';
      location.reload();
    } catch (error) {
      message.textContent = error.message;
      submit.disabled = toggle.disabled = false;
    }
  };
}

async function start() {
  const session = await request('session');
  if (session.username) await openAccount(session);
  else showLogin();
}

start().catch(error => {
  panel.hidden = false;
  form.hidden = true;
  message.textContent = error.message;
  byId('account-reload').hidden = false;
  byId('account-reload').onclick = () => location.reload();
});
