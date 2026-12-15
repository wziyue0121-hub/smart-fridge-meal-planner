// Consent applies to the question currently in the form.
const form = document.getElementById('assistant-form');
const question = document.getElementById('assistant-question');
const consent = document.getElementById('assistant-consent');
const submit = document.getElementById('assistant-submit');
const status = document.getElementById('assistant-status');
const reply = document.getElementById('assistant-reply');
const answer = document.getElementById('assistant-answer');
let pending = false;

function updateSubmit() {
    submit.disabled = pending || !consent.checked || !question.value.trim();
}

consent.addEventListener('change', updateSubmit);
question.addEventListener('input', () => {
    consent.checked = false;
    updateSubmit();
});
window.addEventListener('pageshow', () => {
    consent.checked = false;
    updateSubmit();
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    const text = question.value.trim();
    if (pending || !consent.checked || !text) return;
    pending = true;
    consent.checked = false;
    consent.disabled = true;
    question.readOnly = true;
    updateSubmit();
    reply.hidden = true;
    answer.textContent = '';
    status.textContent = '正在生成菜谱建议…';
    try {
        const response = await fetch('/api/recipe-assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question: text, consentVersion: 1 }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || typeof data.answer !== 'string') {
            status.textContent = data.error || '暂时无法取得菜谱建议，请稍后再试。';
            return;
        }
        answer.textContent = data.answer;
        reply.hidden = false;
        status.textContent = '菜谱建议已生成。';
    } catch {
        status.textContent = '发送失败，请检查网络后重试。';
    } finally {
        pending = false;
        consent.disabled = false;
        question.readOnly = false;
        updateSubmit();
    }
});
