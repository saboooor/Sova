import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

const workerPath = new URL('../../dist/_worker.js', import.meta.url);

test('the built Worker renders a clean missing-page heading and a way home', {
  skip: !existsSync(workerPath) && 'Build the dashboard first',
}, async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const cache = { match: async () => undefined, put: async () => {} };
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => cache } });
  try {
    const worker = (await import(workerPath.href)).default;
    const response: Response = await worker.fetch(
      new Request('https://sova.fyi/missing/path/'),
      { ASSET: { fetch: async () => new Response(null, { status: 404 }) } },
      { waitUntil() {}, passThroughOnException() {} },
    );
    const html = await response.text();
    assert.equal(response.status, 404);
    assert.equal(html.match(/<h1\b/g)?.length, 1);
    assert.equal(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].trim(), '404: Page not found');
    assert.match(html, /href="\/"[^>]*>[\s\S]*Go back home/);
  }
  finally {
    if (original) Object.defineProperty(globalThis, 'caches', original);
    else Reflect.deleteProperty(globalThis, 'caches');
  }
});
