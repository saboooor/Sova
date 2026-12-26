import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { RequestEventCommon } from '@qwik.dev/router';
import { fetchData, handleDiscordLoadError } from './discord';
import { discordBot, DiscordBotError } from './discordBot';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
const request = {
  env: { get: () => 'bot-token' },
  redirect: (status: number, location: string) => new Error(`${status} ${location}`),
  error: (status: number, message: string) => new Error(`${status} ${message}`),
} as unknown as RequestEventCommon;
const url = 'https://discord.com/api/v10/users/@me/guilds';

test('a temporary rate limit retries the same user request without switching credentials', async () => {
  const auth: (string | null)[] = [];
  globalThis.fetch = async (_, init) => {
    auth.push(new Headers(init?.headers).get('authorization'));
    return auth.length === 1 ? Response.json({ retry_after: 0 }, { status: 429 }) : Response.json([]);
  };
  assert.deepEqual(await fetchData(url, request, 'user-token'), []);
  assert.deepEqual(auth, ['Bearer user-token', 'Bearer user-token']);
});

test('persistent rate limits stop after two retries and excessive waits are rejected immediately', async () => {
  let calls = 0;
  globalThis.fetch = async () => Response.json({ retry_after: ++calls <= 3 ? 0 : 60 }, { status: 429 });
  await assert.rejects(fetchData(url, request), { status: 429 });
  assert.equal(calls, 3);
  await assert.rejects(fetchData(url, request), { status: 429 });
  assert.equal(calls, 4);
});

test('HTTP, network and malformed response errors do not become guild data', async () => {
  globalThis.fetch = async () => Response.json({ message: 'unavailable' }, { status: 503 });
  await assert.rejects(fetchData(url, request), { status: 503 });
  globalThis.fetch = async () => new Response('not JSON');
  await assert.rejects(fetchData(url, request), { status: 502 });
  for (const body of [{ code: 10004, message: 'Unknown Guild' }, { retry_after: 1 }]) {
    globalThis.fetch = async () => Response.json(body);
    await assert.rejects(fetchData(url, request), { status: 502 });
  }
  globalThis.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(fetchData(url, request), { status: 503 });
});

test('only an invalid user token redirects to login', async () => {
  globalThis.fetch = async () => Response.json({}, { status: 401 });
  for (const token of ['user-token', '', undefined]) {
    const load = fetchData(url, request, token).catch(err => handleDiscordLoadError(request, err));
    await assert.rejects(load, token === undefined ? /503/ : /302 \/login/);
  }
  assert.throws(() => handleDiscordLoadError(request, new DiscordBotError(429)), /429/);
});

test('bot mutations keep their existing method, JSON payload and no-content handling', async () => {
  let options: RequestInit | undefined;
  globalThis.fetch = async (_, init) => {
    options = init;
    return new Response(null, { status: 204 });
  };
  await discordBot(request, '/route', 'PUT', { name: 'test' });
  assert.equal(options?.method, 'PUT');
  assert.equal(options?.body, '{"name":"test"}');
  assert.equal(new Headers(options?.headers).get('authorization'), 'Bot bot-token');
});
