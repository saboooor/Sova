import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { RequestEventBase } from '@qwik.dev/router';
import { getBotAndUserGuilds } from './discord';

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const request = { env: { get: () => 'bot' } } as unknown as RequestEventBase;
const firstPage = Array.from({ length: 200 }, (_, index) => ({ id: String(100000000000000000n + BigInt(index)) }));

function mockGuilds(pages: { id: string }[][], userGuilds = [
  { id: '100000000000000001', owner: true },
  { id: '100000000000000202', permissions: '8' },
  { id: '100000000000000203', permissions: '0' },
  { id: '100000000000000204', owner: true },
]) {
  const urls: URL[] = [];
  globalThis.fetch = (async (input: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get('authorization');
    if (auth === 'Bearer user') return Response.json(userGuilds);
    assert.equal(auth, 'Bot bot');
    urls.push(new URL(input));
    assert.ok(urls.length <= pages.length);
    return Response.json(pages[urls.length - 1]);
  }) as typeof fetch;
  return urls;
}

test('servers on later bot pages are manageable and non-admin servers stay hidden', async () => {
  const urls = mockGuilds([firstPage, [{ id: '100000000000000202' }]]);
  const result = await getBotAndUserGuilds('user', request);
  assert.ok(!(result instanceof Error));
  assert.deepEqual(result.map(guild => [guild.id, guild.mutual]), [
    ['100000000000000001', true],
    ['100000000000000202', true],
    ['100000000000000204', false],
  ]);
  assert.equal(urls.length, 2);
  assert.equal(urls[1].searchParams.get('after'), firstPage.at(-1)!.id);
});

test('stop on a short page or once every visible server has been matched', async () => {
  const urls = mockGuilds([firstPage], [{ id: firstPage[0].id, owner: true }]);
  await getBotAndUserGuilds('user', request);
  assert.equal(urls.length, 1);
  const empty = mockGuilds([[]]);
  await getBotAndUserGuilds('user', request);
  assert.equal(empty.length, 1);
});

test('a repeated page cannot cause an endless lookup or report an incorrect invitation', async () => {
  const urls = mockGuilds([firstPage, firstPage]);
  await assert.rejects(getBotAndUserGuilds('user', request), /repeated/i);
  assert.equal(urls.length, 2);
});

test('descending pages continue before the smallest returned snowflake', async () => {
  const urls = mockGuilds([[...firstPage].reverse(), [{ id: '99999999999999999' }]], [
    { id: '99999999999999999', owner: true },
  ]);
  const result = await getBotAndUserGuilds('user', request);
  assert.ok(!(result instanceof Error));
  assert.equal(result[0].mutual, true);
  assert.equal(urls[1].searchParams.get('before'), firstPage[0].id);
});
