import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium, expect } from '@playwright/test';

const target = new URL(process.argv[2]);
const local = target.protocol === 'http:' && target.hostname === '127.0.0.1';
assert.ok(local || target.origin === 'https://dev.kalend.tech', 'Use local QA or Web DEV');

let update = false;
let server;
let origin = target.origin;
if (local) {
  server = createServer(async (request, response) => {
    try {
      const path = request.url;
      if (path === '/qa-private' || path === '/api/qa-private') {
        response.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
        response.end('QA-PRIVATE-FINANCIAL-CLINICAL');
        return;
      }
      const upstream = await fetch(new URL(path, target), { redirect: 'manual' });
      response.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') ?? 'text/plain' });
      response.end(Buffer.concat([
        Buffer.from(await upstream.arrayBuffer()),
        Buffer.from(update && path === '/sw.js' ? '\n/* QA worker update */\n' : ''),
      ]));
    } catch {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  assert.equal((await page.goto(origin))?.status(), 200);
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration?.active?.state === 'activated' &&
      Boolean(navigator.serviceWorker.controller) &&
      Boolean(await caches.match('/offline.html')) &&
      Boolean(await caches.match('/icons/kalend-192.png'));
  });
  const cached = () => page.evaluate(async () => {
    const keys = await caches.keys();
    return (await Promise.all(keys.map(async (key) =>
      (await (await caches.open(key)).keys()).map((request) => new URL(request.url).pathname),
    ))).flat().sort();
  });
  const publicAssets = ['/icons/kalend-192.png', '/offline.html'];
  await expect.poll(cached).toEqual(publicAssets);
  if (local) {
    await page.goto(origin + '/qa-private');
    assert.match(await page.locator('body').innerText(), /QA-PRIVATE-FINANCIAL-CLINICAL/);
    assert.equal(await page.evaluate(() => fetch('/api/qa-private').then((r) => r.text())), 'QA-PRIVATE-FINANCIAL-CLINICAL');
    assert.deepEqual(await cached(), publicAssets);
  }
  await context.setOffline(true);
  await page.goto(origin + '/recuperar-senha');
  assert.equal(await page.locator('h1').innerText(), 'Você está sem conexão');
  await context.setOffline(false);
  assert.equal((await page.reload())?.status(), 200);
  assert.notEqual(await page.title(), 'Kalend — sem conexão');
  assert.deepEqual(await cached(), publicAssets);
  if (local) {
    update = true;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
        registration.waiting.postMessage({ type: 'KALEND_UPDATE' });
      });
    });
    assert.deepEqual(await cached(), publicAssets);
  }
  console.log(`PWA browser passed on ${origin}: installation, cache allowlist, offline and reconnect${local ? ', protected fixture and worker update' : ''}`);
} finally {
  await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
}
