import { accountKeys, useAccountStorage } from './storage.js';
import { createVault, sealVault, unlockVault, vaultKey } from './offline-vault.js';

const byId = id => document.getElementById(id);
const panel = byId('account-panel');
const form = byId('account-form');
const message = byId('account-message');

function openInventory({ key, vault, state, saved }) {
  const status = byId('sync-status');
  const retry = byId('sync-retry');
  const data = new Map(state);
  let dirty = false;
  let pending;
  let failed = false;
  let locking = false;

  function show(text, canRetry = false) {
    status.textContent = text;
    retry.hidden = !canRetry;
  }

  async function flush() {
    if (pending) return pending;
    if (failed || !dirty) return;
    pending = (async () => {
      while (dirty) {
        dirty = false;
        show('正在保存到此浏览器…');
        try {
          const next = await sealVault(vault, key, Object.fromEntries(data));
          if (localStorage.getItem(vaultKey) !== saved) {
            throw new Error('另一个页面已更新本机数据，请锁定后重新登录。');
          }
          localStorage.setItem(vaultKey, next);
          saved = next;
        } catch (error) {
          dirty = failed = true;
          show('尚未保存。' + error.message, true);
          return;
        }
      }
      show('已保存到此浏览器');
    })().finally(() => { pending = undefined; });
    return pending;
  }

  function change(name, value) {
    if (!accountKeys.includes(name) || (data.get(name) ?? null) === value) return;
    if (value === null) data.delete(name);
    else data.set(name, value);
    dirty = true;
    queueMicrotask(flush);
  }

  useAccountStorage({
    getItem: name => data.get(name) ?? null,
    setItem: (name, value) => change(name, String(value)),
    removeItem: name => change(name, null),
  });

  retry.textContent = '重试保存';
  retry.onclick = () => {
    failed = false;
    void flush();
  };
  const lock = byId('logout');
  lock.textContent = '锁定';
  lock.onclick = async () => {
    if (locking) return;
    locking = true;
    byId('fridge-app').inert = true;
    await flush();
    if (dirty && !window.confirm('有改动尚未保存。锁定后将放弃这些改动，是否继续？')) {
      locking = false;
      byId('fridge-app').inert = false;
      return;
    }
    dirty = false;
    location.reload();
  };

  window.addEventListener('beforeunload', event => {
    if (dirty || pending) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  byId('sync-refresh').hidden = true;
  byId('account-name').textContent = vault.username;
  byId('account-toolbar').hidden = false;
  byId('storage-label').textContent = 'Smart Fridge · Group 13 · 离线数据加密保存在此浏览器';
  panel.hidden = true;
  byId('fridge-app').hidden = false;
  show('已保存到此浏览器');
  return import('./app.js');
}

function start() {
  panel.hidden = false;
  byId('toggle-register').hidden = true;
  if (!globalThis.crypto?.subtle) throw new Error('当前浏览器无法加密本机数据，请用新版 Edge 或 Chrome 打开。');

  const originalVault = localStorage.getItem(vaultKey);
  const creating = originalVault === null;
  byId('account-heading').textContent = creating ? '创建离线账号' : '登录离线 Smart Fridge';
  byId('account-description').textContent = creating
    ? '设置一个本机账号，密码用于加密库存和清单。请记住密码，离线账号无法找回。'
    : '用本机账号和密码打开库存。无需联网。';
  byId('login-submit').textContent = creating ? '创建账号并进入' : '登录';
  if (creating) byId('login-password').autocomplete = 'new-password';

  form.onsubmit = async event => {
    event.preventDefault();
    const username = byId('login-username').value.trim().toLowerCase();
    const passwordInput = byId('login-password');
    const submit = byId('login-submit');
    if (submit.disabled) return;
    submit.disabled = true;
    message.textContent = creating ? '正在创建本机账号…' : '正在解锁本机数据…';
    try {
      if (!creating) {
        const unlocked = await unlockVault(originalVault, username, passwordInput.value);
        if (localStorage.getItem(vaultKey) !== originalVault) {
          throw new Error('本机数据已更新，请重新打开此页面再登录。');
        }
        await openInventory({ ...unlocked, saved: originalVault });
      } else {
        const legacy = accountKeys.flatMap(name => {
          const value = localStorage.getItem(name);
          return value === null ? [] : [[name, value]];
        });
        const created = await createVault(username, passwordInput.value, Object.fromEntries(legacy));
        if (localStorage.getItem(vaultKey) !== null ||
            legacy.some(([name, value]) => localStorage.getItem(name) !== value)) {
          throw new Error('本机数据已更新，请重新打开此页面再设置账号。');
        }
        localStorage.setItem(vaultKey, created.saved);
        for (const [name] of legacy) localStorage.removeItem(name);
        await openInventory({ ...created, state: legacy });
      }
      passwordInput.value = '';
    } catch (error) {
      passwordInput.value = '';
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
}

try {
  start();
} catch (error) {
  form.hidden = true;
  message.textContent = '无法打开离线账号。' + error.message;
}
