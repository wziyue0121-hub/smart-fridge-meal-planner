import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
};

const assets = {};
for (const name of await readdir('web')) {
    const mime = types[name.slice(name.lastIndexOf('.'))];
    if (!mime) throw new Error('Unknown web asset: ' + name);
    assets['/' + name] = [mime, (await readFile('web/' + name)).toString('base64')];
}

await rm('dist', { recursive: true, force: true });
await mkdir('dist/server', { recursive: true });
const handler = await readFile('worker/index.mjs', 'utf8');
await writeFile('dist/server/index.js', 'const assets = ' + JSON.stringify(assets) + ';\n' + handler);
