import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Collection, type Message } from 'discord.js';
import getTranscript from '../src/util/messages/getTranscript';

const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });

function messages() {
  const guild = {
    id: 'guild', name: 'Server', iconURL: () => null,
    members: { fetch: async () => null },
  };
  const message = {
    id: 'one', createdAt: new Date(0), author: { id: 'author', username: 'Name', avatarURL: () => null },
    guild, channel: { id: 'ticket', name: 'support', guild },
    attachments: new Collection(), reactions: { cache: new Collection() },
  } as unknown as Message<true>;
  return new Collection([['one', message]]);
}

function respond(body: string, status = 200) {
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    assert.equal(init?.method, 'POST');
    assert.equal(JSON.parse(String(init.body)).channel.id, 'ticket');
    return new Response(body, { status });
  }) as typeof fetch;
}

test('the upload has a deadline and propagates network failures', async () => {
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    assert.ok(init?.signal instanceof AbortSignal);
    throw new Error('offline');
  }) as typeof fetch;
  await assert.rejects(getTranscript(messages()), /offline/);
});

test('accepts a plain link or JSON string from the transcript service', async () => {
  const link = 'https://transcript.luminescent.dev/view/123?key=abc';
  for (const body of [link + '\n', JSON.stringify(link)]) {
    respond(body);
    assert.equal(await getTranscript(messages()), link);
  }
});

test('HTTP failures cannot be mistaken for links or expose the response body', async () => {
  respond('sensitive response data', 502);
  await assert.rejects(getTranscript(messages()), { message: 'Transcript upload failed (HTTP 502).' });
});

test('malformed, unsafe or oversized responses trigger the caller fallback', async () => {
  for (const body of [
    '', 'not a URL', '"invalid', '<html>Error</html>', 'javascript:alert(1)', 'https://user:pass@example.com/',
    'https://example.com/\nother text', 'https://example.com/' + 'x'.repeat(1024),
    JSON.stringify({ error: 'unavailable' }),
  ]) {
    respond(body);
    await assert.rejects(getTranscript(messages()), { message: 'Transcript service returned an invalid link.' });
  }
});
