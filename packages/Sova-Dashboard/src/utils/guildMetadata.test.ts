import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { RequestEventBase } from '@qwik.dev/router';
import { getGuild } from './discord';

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const request = (guildId: string) => ({ params: { guildId }, env: { get: () => 'test' } }) as unknown as RequestEventBase;
const roles = [{ id: 'low', position: 1 }, { id: 'high', position: 5 }];
const channels = [{ id: 'later', position: 3 }, { id: 'earlier', position: 1 }];

test('fresh metadata needs two requests and cached reads need none', async () => {
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    urls.push(url);
    if (url.endsWith('/channels')) return Response.json(channels);
    if (url.endsWith('/roles')) return Response.json(roles);
    return Response.json({ id: 'first', roles });
  }) as typeof fetch;

  const data = await getGuild(request('first'));
  assert.equal(urls.length, 2);
  assert.deepEqual(data.roles.map(role => role.id), ['high', 'low']);
  assert.deepEqual(data.guild.roles.map(role => role.id), ['low', 'high']);
  assert.deepEqual(data.channels.map(channel => channel.id), ['earlier', 'later']);
  assert.equal(await getGuild(request('first')), data);
  assert.equal(urls.length, 2);
  await getGuild(request('first'), true);
  assert.equal(urls.length, 4);
});

test('a delayed read cannot replace metadata from a newer forced refresh', async () => {
  let release!: (value: Response) => void;
  const pending = new Promise<Response>(resolve => { release = resolve; });
  let reads = 0;
  globalThis.fetch = (async (url: string) => {
    if (url.endsWith('/channels')) return Response.json(channels);
    if (url.endsWith('/roles')) return Response.json(roles);
    if (++reads === 1) return pending;
    return Response.json({ name: 'fresh', roles });
  }) as typeof fetch;

  const delayed = getGuild(request('overlap'));
  const refreshed = await getGuild(request('overlap'), true);
  release(Response.json({ name: 'old', roles }));
  assert.equal((await delayed).guild.name, 'old');
  assert.equal((await getGuild(request('overlap'))).guild.name, 'fresh');
  assert.equal(reads, 2);
  assert.equal(refreshed.guild.name, 'fresh');
});

test('a failed refresh is never cached and the next read can retry', async () => {
  let reads = 0;
  globalThis.fetch = (async (url: string) => {
    if (url.endsWith('/channels')) return Response.json(channels);
    if (url.endsWith('/roles')) return Response.json(roles);
    if (++reads === 1) return Response.json({ code: 10004 }, { status: 404 });
    return Response.json({ name: 'retry', roles });
  }) as typeof fetch;
  await assert.rejects(getGuild(request('retry')));
  assert.equal((await getGuild(request('retry'))).guild.name, 'retry');
  assert.equal(reads, 2);
});
