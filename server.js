import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createAccountApi } from './account-api.js';

const types = {
  html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', jpg: 'image/jpeg',
};
const port = Number(process.env.PORT || 8000);
const host = process.env.HOST || '127.0.0.1';
const api = createAccountApi(process.env.FRIDGE_DATA_DIR || '.fridge-data');
const publicFiles = new Set([
  'index.html', 'styles.css', 'hero-illustration.jpg', 'ingredients.json', 'recipes.json',
  'app.js', 'inventory.js', 'inventory-records.js', 'inventory-store.js', 'delete-inventory.js',
  'ingredients.js', 'expiry.js', 'recommendation.js', 'stock-check.js', 'custom-recipes.js',
  'quick-actions.js', 'storage.js', 'account.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
]);

createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('X-Frame-Options', 'DENY');
  if (path.startsWith('/api/')) {
    await api(request, response, path);
    return;
  }
  const filename = path === '/' ? 'index.html' : path.slice(1);
  const match = /^[a-z0-9-]+\.(html|js|css|json|jpg|png|webmanifest)$/i.exec(filename);
  if (!match || !publicFiles.has(filename)) {
    response.writeHead(404).end();
    return;
  }
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const file = await readFile(new URL(filename, import.meta.url));
    response.writeHead(200, {
      'Content-Type': types[match[1].toLowerCase()] + (['jpg', 'png'].includes(match[1]) ? '' : '; charset=utf-8'),
      'Content-Length': file.length,
      'Cache-Control': 'no-cache',
    }).end(request.method === 'HEAD' ? undefined : file);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, host, () => {
  console.log('Smart Fridge: http://' + host + ':' + port);
});
