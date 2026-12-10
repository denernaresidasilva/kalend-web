import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { verifyPwaAssets } from '../ops/verify-pwa-assets.mjs';

test('PWA release gate rejects missing, substituted and mistyped assets', async (t) => {
  const assets = {
    '/sw.js': 'application/javascript',
    '/offline.html': 'text/html',
    '/icons/kalend-192.png': 'image/png',
  };
  const contents = Object.fromEntries(await Promise.all(Object.keys(assets).map(async (path) => [
    path, await readFile(new URL(`../../public${path}`, import.meta.url)),
  ])));
  let offline = { status: 200, type: 'text/html', body: contents['/offline.html'] };
  const server = createServer((request, response) => {
    if (request.url === '/offline.html') {
      response.writeHead(offline.status, { 'Content-Type': offline.type }).end(offline.body);
    } else {
      response.writeHead(200, { 'Content-Type': assets[request.url] }).end(contents[request.url]);
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  await verifyPwaAssets(origin);
  offline = { ...offline, status: 404 };
  await assert.rejects(verifyPwaAssets(origin), /offline.html returned HTTP 404/);
  offline = { ...offline, status: 200, type: 'text/plain' };
  await assert.rejects(verifyPwaAssets(origin), /Invalid MIME/);
  offline = { ...offline, type: 'text/html', body: 'Unrelated HTML' };
  await assert.rejects(verifyPwaAssets(origin), /Unexpected content/);
});
