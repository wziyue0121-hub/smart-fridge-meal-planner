self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Account pages and records always come from the network.
self.addEventListener('fetch', (event) => {
    if (event.request.mode !== 'navigate') return;
    event.respondWith(fetch(event.request).catch(() => new Response(
        '<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Smart Fridge</title><main><h1>暂时没有网络连接</h1><p>连接网络后重新打开 Smart Fridge，即可登录并同步库存。</p><a href="/">重试</a></main></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    )));
});
