import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import type { RequestEventCommon } from '@qwik.dev/router';
import { getGuildAccess } from '../utils/guildAccess';

const workerPath = new URL('../../dist/_worker.js', import.meta.url);

test('anonymous page loads redirect only for actual dashboard paths', {
  skip: !existsSync(workerPath) && 'Build the dashboard first',
}, async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const cache = { match: async () => undefined, put: async () => {} };
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => cache } });
  try {
    const worker = (await import(workerPath.href)).default;
    const load = async (path: string): Promise<Response> => worker.fetch(
      new Request(`https://sova.fyi${path}`),
      { ASSET: { fetch: async () => new Response(null, { status: 404 }) } },
      { waitUntil() {}, passThroughOnException() {} },
    );
    for (const path of ['/dashboard/', '/dashboard/111111111111111111/']) {
      const response = await load(path);
      assert.equal(response.status, 302, path);
      assert.equal(response.headers.get('location'), '/login', path);
    }
    for (const path of ['/?next=/dashboard/settings', '/legal/?return=/dashboard/']) {
      const response = await load(path);
      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get('location'), null, path);
    }
  }
  finally {
    if (original) Object.defineProperty(globalThis, 'caches', original);
    else Reflect.deleteProperty(globalThis, 'caches');
  }
});

test('an unauthenticated settings submission remains forbidden', async () => {
  const request = { method: 'POST', cookie: { get: () => undefined } } as unknown as RequestEventCommon;
  assert.equal(await getGuildAccess(request), false);
});
