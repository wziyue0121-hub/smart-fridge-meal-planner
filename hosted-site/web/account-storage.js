const values = new Map();
let revision = 0;
let dirty = false;
let pending = null;
let conflict = false;

function updateStatus(label, status = '') {
    const field = document.getElementById('account-sync');
    field.textContent = label;
    field.dataset.status = status;
    document.getElementById('account-retry').hidden = status !== 'error' || conflict;
}

export async function loadAccount() {
    const response = await fetch('/api/state', { cache: 'no-store' });
    if (response.status === 401) {
        location.replace('/');
        throw new Error('会话已过期。');
    }
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    revision = body.revision;
    for (const [key, value] of Object.entries(body.state)) values.set(key, value);
    document.getElementById('account-user').textContent = body.username;
    updateStatus('已同步');
}

export function hasUnsyncedChanges() {
    return dirty || pending !== null;
}

export function flushAccount() {
    if (pending) return pending;
    if (!dirty) return Promise.resolve(true);
    if (conflict) return Promise.resolve(false);
    pending = (async () => {
        try {
            while (dirty) {
                dirty = false;
                updateStatus('正在同步…', 'pending');
                const response = await fetch('/api/state', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ revision, state: Object.fromEntries(values) }),
                });
                const body = await response.json();
                if (response.status === 409) conflict = true;
                if (!response.ok) throw new Error(body.error);
                revision = body.revision;
            }
            updateStatus('已同步');
            return true;
        } catch (error) {
            dirty = true;
            updateStatus(conflict ? '同步冲突：其他设备已更新。重新打开会读取线上版本。'
                : '尚未同步：' + (error instanceof TypeError ? '请检查网络。' : error.message), 'error');
            return false;
        } finally {
            pending = null;
        }
    })();
    return pending;
}

function markDirty() {
    dirty = true;
    updateStatus('等待同步…', 'pending');
    queueMicrotask(() => { if (!conflict) void flushAccount(); });
}

export const accountStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); markDirty(); },
    removeItem(key) { if (values.delete(key)) markDirty(); },
};
