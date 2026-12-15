import './install.js';
import './recipe-assistant.js';
import { flushAccount, hasUnsyncedChanges, loadAccount } from './account-storage.js';

document.getElementById('account-retry').addEventListener('click', () => { void flushAccount(); });
window.addEventListener('online', () => { void flushAccount(); });
const accountBar = document.getElementById('account-bar');
accountBar.addEventListener('click', async event => {
    if (!['account-logout', 'account-delete'].includes(event.target.id)) return;
    const deleting = event.target.id === 'account-delete';
    if (deleting && !confirm('确定永久删除账号及其在线库存、菜谱和购物清单吗？')) return;
    if (!deleting && !await flushAccount() && !confirm('有修改尚未同步。仍然退出？')) return;
    try {
        const response = await fetch(deleting ? '/api/account' : '/api/logout', { method: deleting ? 'DELETE' : 'POST' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        location.replace('/');
    } catch (error) {
        const target = document.getElementById('account-sync');
        target.textContent = '操作失败，请检查网络并重试。';
        target.dataset.status = 'error';
    }
});
window.addEventListener('beforeunload', event => {
    if (hasUnsyncedChanges()) event.preventDefault();
});

try {
    await loadAccount();
    await import('./app.js');
} catch (error) {
    const target = document.getElementById('account-sync');
    target.textContent = '无法加载库存，请检查网络后刷新。';
    target.dataset.status = 'error';
}
