import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import type { RequestEvent } from '@qwik.dev/router';
import { onGet } from './index';

test('login failures keep provider diagnostics out of redirects and logs', async () => {
  const previousFetch = globalThis.fetch;
  const previousError = console.error;
  const logs: string[] = [];
  const request = {
    url: new URL('https://sova.fyi/login?code=sample&state=state'),
    env: { get: () => 'local' },
    cookie: { get: () => ({ value: 'state' }), delete() {} },
    redirect: (status: number, path: string) => new Error(`${status} ${path}`),
  } as unknown as RequestEvent;
  try {
    console.error = (...args) => { logs.push(args.join(' ')); };
    globalThis.fetch = async () => { throw new Error('internal-diagnostics'); };
    await assert.rejects(async () => onGet(request), /^Error: 302 \/\?error=login$/);
    assert.match(logs.join(' '), /token exchange/i);
    assert.doesNotMatch(logs.join(' '), /internal-diagnostics/);
  }
  finally {
    globalThis.fetch = previousFetch;
    console.error = previousError;
  }
});

const workerPath = new URL('../../../dist/_worker.js', import.meta.url);
test('the built home page offers a retry only for the known login error', {
  skip: !existsSync(workerPath) && 'Build the dashboard first',
}, async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const cache = { match: async () => undefined, put: async () => {} };
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => cache } });
  try {
    const worker = (await import(workerPath.href)).default;
    const home = async (query: string) => {
      const response: Response = await worker.fetch(
        new Request(`https://sova.fyi/${query}`),
        { ASSET: { fetch: async () => new Response(null, { status: 404 }) } },
        { waitUntil() {}, passThroughOnException() {} },
      );
      assert.equal(response.status, 200);
      return (await response.text()).match(/<div[^>]*role="alert"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    };
    const alert = await home('?error=login');
    assert.ok(alert);
    assert.match(alert, /href="\/login"[^>]*>Try again/);
    assert.match(alert, /href="\/"[^>]*>Dismiss/);
    assert.equal(await home(''), undefined);
    assert.equal(await home('?error=arbitrary-text'), undefined);
  }
  finally {
    if (original) Object.defineProperty(globalThis, 'caches', original);
    else Reflect.deleteProperty(globalThis, 'caches');
  }
});

test('provider failures stop authorization and show the safe retry', async () => {
  const request = {
    url: new URL('https://sova.fyi/login?error=server_error&state=current'),
    cookie: { get: () => ({ value: 'current' }), delete() {} },
    redirect: (status: number, path: string) => new Error(`${status} ${path}`),
  } as unknown as RequestEvent;
  await assert.rejects(async () => onGet(request), /^Error: 302 \/\?error=login$/);
});
