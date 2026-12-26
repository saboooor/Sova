import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { AutocompleteInteraction, ChatInputCommandInteraction, Client } from 'discord.js';
import { github } from '../src/commands/utilities/github';

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const client = {} as Client<true>;

async function lookup(repo: string) {
  const edits: unknown[] = [];
  const interaction = {
    options: { getString: () => repo },
    async editReply(value: unknown) { edits.push(value); },
  } as unknown as ChatInputCommandInteraction;
  await github.execute(interaction, client);
  assert.equal(edits.length, 1);
  return JSON.stringify(edits[0]);
}

async function complete(value: string) {
  const responses: { name: string; value: string }[][] = [];
  await github.autoComplete!(client, {
    options: { getFocused: () => value },
    async respond(choices: typeof responses[number]) { responses.push(choices); },
  } as unknown as AutocompleteInteraction);
  assert.equal(responses.length, 1);
  return responses[0]!;
}

test('rejects extra API paths and queries before sending a request', async () => {
  let requests = 0;
  globalThis.fetch = (async () => { requests++; return new Response(); }) as typeof fetch;
  for (const input of ['owner', 'owner/..', 'owner/name/issues', 'owner/name?foo=bar', 'https://example.com/owner/name']) {
    assert.match(await lookup(input), /owner\/name/);
  }
  assert.equal(requests, 0);
});

test('a public repository uses web links, subscriber count and safe mention settings', async () => {
  globalThis.fetch = (async (url: string) => {
    assert.equal(url, 'https://api.github.com/repos/owner/name');
    return Response.json({
      full_name: 'owner/name', owner: { avatar_url: 'https://example.com/avatar.png' },
      created_at: '2020-01-01T00:00:00Z', pushed_at: null, description: '@everyone',
      stargazers_count: 10, watchers_count: 10, forks_count: 2, subscribers_count: 3, open_issues_count: 4,
      license: { name: 'Other', url: null },
    });
  }) as typeof fetch;
  const result = await lookup('https://github.com/owner/name/');
  assert.match(result, /3 watchers/);
  assert.ok(result.includes('https://github.com/owner/name/stargazers'));
  assert.ok(result.includes('https://github.com/owner/name/forks'));
  assert.deepEqual(JSON.parse(result).allowedMentions.parse, []);
  assert.doesNotMatch(result, /null|undefined|NaN/);
});

test('missing repos, rate limits and malformed responses have clear outcomes', async () => {
  for (const [status, expected] of [[404, /not found/], [403, /limiting/], [429, /limiting/], [500, /try again/], [200, /try again/]] as const) {
    globalThis.fetch = (async () => new Response('error page', { status })) as typeof fetch;
    assert.match(await lookup('owner/name'), expected);
  }
  globalThis.fetch = (async () => { throw new Error('offline'); }) as typeof fetch;
  assert.match(await lookup('owner/name'), /try again/);
  assert.deepEqual(await complete('test'), []);
});

test('malformed search entries cannot hide later results or become non-string choices', async () => {
  globalThis.fetch = async () => Response.json({ items: [
    { full_name: ['owner/invalid'] }, null, {}, { full_name: 'owner/valid' },
  ] });
  assert.deepEqual(await complete('owner'), [{ name: 'owner/valid', value: 'owner/valid' }]);
});

test('autocomplete encodes user input and respects Discord choice limits', async () => {
  let requested: URL | undefined;
  globalThis.fetch = (async (url: string) => {
    requested = new URL(url);
    const items = Array.from({ length: 30 }, (_, i) => ({ full_name: `owner/name${i}` }));
    items.unshift({ full_name: 'owner/' + 'a'.repeat(100) });
    return Response.json({ items });
  }) as typeof fetch;
  const results = await complete('c++&per_page=1');
  assert.equal(requested?.searchParams.get('q'), 'c++&per_page=1');
  assert.equal(requested?.searchParams.get('per_page'), '25');
  assert.equal(results.length, 25);
  assert.ok(results.every(item => item.value.length <= 100 && item.name === item.value));
  assert.deepEqual(await complete('  '), []);
});
