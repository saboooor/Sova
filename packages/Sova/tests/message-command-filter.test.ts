import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Client, Message } from 'discord.js';
import { createLogger } from 'winston';

const previous = global.logger;
let handle: typeof import('../src/events/messageCreate/command').default;
before(async () => {
  global.logger = createLogger({ silent: true });
  const original = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    handle = (await import('../src/events/messageCreate/command')).default;
  }
  finally {
    if (original === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = original;
  }
});
after(() => { global.logger = previous; });

function fixture() {
  const client = { user: { toString: () => '<@bot>' } } as unknown as Client<true>;
  let checks = 0;
  const me = {
    id: 'bot',
    permissionsIn() {
      checks++;
      return { has: () => false };
    },
  };
  return {
    checks: () => checks,
    send: (content: string, member: typeof me | null = me) => handle(client, {
      content, guild: { members: { me: member } }, channel: {}, author: { bot: false },
      reply: () => assert.fail('bot cannot send messages here'),
    } as unknown as Message<true>),
  };
}

test('ordinary guild messages and bare mentions do not compute channel permissions', async () => {
  const { send, checks } = fixture();
  for (let i = 0; i < 1000; i++) await send('ordinary conversation');
  await send('<@someone> help');
  await send('<@bot>');
  assert.equal(checks(), 0);
});

test('prefixed requests still require channel permissions and a cached bot member', async () => {
  const { send, checks } = fixture();
  await send('<@bot> unknown');
  assert.equal(checks(), 1);
  await send('<@bot> unknown', null);
  assert.equal(checks(), 1);
});

test('private commands are ignored when the sender has no cached membership', async () => {
  const client = { user: { toString: () => '<@bot>' }, guilds: { cache: new Map([['811354612547190794', { members: { cache: new Map() } }]]) } };
  const me = { id: 'bot', permissionsIn: () => ({ has: () => true }) };
  await handle(client as unknown as Client<true>, {
    content: '<@bot> reloadcmds', guild: { members: { me } }, channel: {}, author: { bot: false }, member: null,
  } as unknown as Message<true>);
});
