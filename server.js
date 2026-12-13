import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const types = {
  html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', jpg: 'image/jpeg',
};
const port = Number(process.env.PORT || 8000);

createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  const filename = path === '/' ? 'index.html' : path.slice(1);
  const match = /^[a-z0-9-]+\.(html|js|css|json|jpg)$/i.exec(filename);
  if (!match || ['server.js', 'package.json'].includes(filename)) {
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
      'Content-Type': types[match[1].toLowerCase()] + (match[1] === 'jpg' ? '' : '; charset=utf-8'),
      'Content-Length': file.length,
      'Cache-Control': 'no-cache',
    }).end(request.method === 'HEAD' ? undefined : file);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Smart Fridge: http://127.0.0.1:' + port);
});
