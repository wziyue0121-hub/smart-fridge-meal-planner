import './install.js';

const form = document.getElementById('account-form');
const change = document.getElementById('switch-mode');
const submit = document.getElementById('submit-account');
const message = document.getElementById('account-message');
let registering = false;

change.addEventListener('click', () => {
    registering = !registering;
    document.getElementById('account-title').textContent = registering ? '创建冰箱账号' : '登录你的冰箱';
    document.getElementById('account-description').textContent = registering
        ? '用户名 3–24 个字符。密码至少 8 个字符，请使用独立的密码。'
        : '用同一个账号，在手机和电脑上查看库存与购物清单。';
    document.getElementById('switch-prompt').textContent = registering ? '已有账号？' : '第一次使用？';
    change.textContent = registering ? '返回登录' : '创建账号';
    submit.textContent = registering ? '注册并进入' : '登录';
    form.elements.password.autocomplete = registering ? 'new-password' : 'current-password';
    form.elements.password.value = '';
    message.textContent = '';
    form.elements.username.focus();
});

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    change.disabled = true;
    message.textContent = '';
    const data = Object.fromEntries(new FormData(form));
    try {
        const result = await fetch(registering ? '/api/register' : '/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        const body = await result.json();
        if (!result.ok) throw new Error(body.error);
        location.replace('/');
    } catch (error) {
        message.textContent = error instanceof TypeError ? '无法连接服务器，请检查网络后重试。' : error.message;
    } finally {
        submit.disabled = false;
        change.disabled = false;
    }
});
