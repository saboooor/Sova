import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import type { Client, EmbedBuilder } from 'discord.js';
import { createLogger } from 'winston';
import { createVoteApp } from '../src/handlers/webhook';

const originalLogger = global.logger;
before(() => { global.logger = createLogger({ silent: true }); });
after(() => { global.logger = originalLogger; });

const id = '123456789012345678';
const secret = 'test-secret';

async function post(body: unknown, header?: string, auth?: string, send?: (message: { embeds: EmbedBuilder[] }) => Promise<void>) {
  const channel = send && { isSendable: () => true, send };
  const client = {
    guilds: { cache: new Map([['811354612547190794', { channels: { cache: new Map([['931848198773948427', channel]]) } }]]) },
    users: { cache: new Map() },
  } as unknown as Client;
  const server = createVoteApp(client, auth).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(header ? { authorization: header } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(2000),
    });
    return { status: response.status, text: await response.text() };
  }
  finally {
    server.close();
  }
}

test('missing or wrong authorization always finishes with 401, even without a configured secret', async () => {
  assert.equal((await post({ user: id })).status, 401);
  assert.equal((await post({ user: id }, 'wrong', secret)).status, 401);
  assert.equal((await post({ user: id }, undefined, secret)).status, 401);
  assert.equal((await post('invalid vote', 'wrong', secret)).status, 401);
});

test('invalid vote bodies do not reach Discord', async () => {
  for (const body of [{}, { user: 'not an ID' }, { id: [id] }, undefined]) {
    assert.equal((await post(body, secret, secret)).status, 400);
  }
});

test('both supported payloads deliver one notification before success', async () => {
  const notifications: string[] = [];
  for (const body of [{ id }, { user: id }]) {
    const response = await post(body, secret, secret, async ({ embeds }) => {
      notifications.push(embeds[0]!.toJSON().description!);
    });
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.text), { message: 'pog' });
  }
  assert.deepEqual(notifications, Array(2).fill(`Thank you for voting, <@${id}>!`));
});

test('a missing destination or failed Discord send returns a retryable response', async () => {
  assert.equal((await post({ id }, secret, secret)).status, 503);
  const response = await post({ id }, secret, secret, async () => { throw new Error('Discord unavailable'); });
  assert.equal(response.status, 503);
});
