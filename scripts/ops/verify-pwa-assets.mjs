import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export async function verifyPwaAssets(origin) {
  const assets = [
    ['/sw.js', /^(application|text)\/javascript\b/i],
    ['/offline.html', /^text\/html\b/i],
    ['/icons/kalend-192.png', /^image\/png\b/i],
  ];
  await Promise.all(assets.map(async ([path, mime]) => {
    const [response, expected] = await Promise.all([
      fetch(new URL(path, origin), { redirect: 'error', signal: AbortSignal.timeout(5000) }),
      readFile(new URL(`../../public${path}`, import.meta.url)),
    ]);
    assert.equal(response.status, 200, `PWA asset ${path} returned HTTP ${response.status}`);
    assert.match(response.headers.get('content-type') ?? '', mime, `Invalid MIME for ${path}`);
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(expected), `Unexpected content for ${path}`);
  }));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await verifyPwaAssets(process.argv[2]);
  console.log('PWA_REQUIRED_ASSETS_VERIFIED');
}
