import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient, type InStatement } from '@libsql/client';
import { getTableColumns } from 'drizzle-orm';
import type { Client, GuildMember, Message } from 'discord.js';

const local = createClient({ url: 'file::memory:' });
let settings: typeof import('../src/util/guild/settings');
let restore: () => void;
let statements = 0;
let failNext = false;

before(async () => {
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db, settings: table } = await import('../src/util/db/drizzle');
    settings = await import('../src/util/guild/settings');
    const columns = Object.values(getTableColumns(table)).map(column => `"${column.name}"`);
    await local.execute(`CREATE TABLE settings (${columns.join(', ')}, PRIMARY KEY (Id))`);
    // Run the actual Drizzle queries against a dedicated, disposable database.
    const execute = db.$client.execute;
    restore = () => { db.$client.execute = execute; };
    Object.assign(db.$client, { async execute(statement: InStatement) {
      statements++;
      if (failNext) {
        failNext = false;
        throw new Error('offline');
      }
      return local.execute(statement);
    } });
  }
  finally {
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
});
after(() => {
  restore?.();
  local.close();
});

test('concurrent and subsequent settings reads execute one query per guild', async () => {
  await local.execute({ sql: 'INSERT INTO settings (Id, Reactions) VALUES (?, ?)', args: ['busy', '[]'] });
  const count = statements;
  const results = await Promise.all(Array.from({ length: 100 }, () => settings.getGuildSettings('busy')));
  assert.equal(statements - count, 1);
  assert.equal(results[0]?.Id, 'busy');
  assert.ok(results.every(item => item === results[0]));
  assert.equal((await settings.getGuildSettings('busy'))?.Reactions, results[0]?.Reactions);
  assert.equal(statements - count, 1);
  assert.equal(await settings.getGuildSettings('another'), undefined);
  assert.equal(statements - count, 2);
});

test('creating a settings row or clearing the cache invalidates the old result', async () => {
  assert.equal(await settings.getGuildSettings('new'), undefined);
  await settings.ensureGuildSettings('new');
  assert.equal((await settings.getGuildSettings('new'))?.Id, 'new');
  await local.execute({ sql: 'UPDATE settings SET ShortenAfterLines = 10 WHERE Id = ?', args: ['new'] });
  settings.clearGuildSettings('new');
  assert.equal((await settings.getGuildSettings('new'))?.ShortenAfterLines, 10);
});

test('a dashboard change to ticket access takes effect before the cache expires', async () => {
  const { default: openTicket } = await import('../src/util/tickets/openTicket');
  const id = 'tickets';
  await local.execute({ sql: 'INSERT INTO settings (Id, Tickets) VALUES (?, ?)', args: [id, '{"enabled":true}'] });
  assert.equal((await settings.getGuildSettings(id))?.Tickets?.enabled, true);
  await local.execute({ sql: 'UPDATE settings SET Tickets = ? WHERE Id = ?', args: ['{"enabled":false}', id] });
  const member = { id: 'caller', guild: { id, members: {} } } as GuildMember;
  assert.equal(await openTicket(member), 'Tickets are disabled in this server.');
  assert.equal((await settings.getGuildSettings(id))?.Tickets?.enabled, false);
});

test('disabling the long-message shortener immediately stops replacements and deletions', async () => {
  const { default: shorten } = await import('../src/events/messageCreate/shortener');
  const id = 'shortener';
  await local.execute({ sql: 'INSERT INTO settings (Id, ShortenAfterLines) VALUES (?, 2)', args: [id] });
  assert.equal((await settings.getGuildSettings(id))?.ShortenAfterLines, 2);
  await local.execute({ sql: 'UPDATE settings SET ShortenAfterLines = NULL WHERE Id = ?', args: [id] });

  const actions: string[] = [];
  const message = {
    guild: { id }, inGuild: () => true, author: {}, content: 'two\nlines',
    attachments: new Map(), stickers: new Map(), deletable: true,
    channel: { send: async () => actions.push('send') },
    delete: async () => actions.push('delete'),
  } as unknown as Message;
  await shorten({} as Client, message);
  assert.deepEqual(actions, []);
});

test('a new welcome destination takes effect even with warm guild settings', async () => {
  const { default: memberMessage } = await import('../src/util/guild/memberMessage');
  const id = 'welcome';
  const config = (channelId: string) => JSON.stringify({ join: { channelId, message: { components: [{ type: 10, content: 'Hello' }] } } });
  await local.execute({ sql: 'INSERT INTO settings (Id, LeaveJoinMessage) VALUES (?, ?)', args: [id, config('old')] });
  await settings.getGuildSettings(id);
  await local.execute({ sql: 'UPDATE settings SET LeaveJoinMessage = ? WHERE Id = ?', args: [config('new'), id] });

  const sent: string[] = [];
  const cache = new Map(['old', 'new'].map(name => [name, {
    isTextBased: () => true, isSendable: () => true, send: async () => sent.push(name),
  }]));
  await memberMessage({ id: 'member', user: { username: 'User' }, guild: { id, channels: { cache } } } as unknown as GuildMember, 'join');
  assert.deepEqual(sent, ['new']);
});

test('failed queries can be retried immediately', async () => {
  failNext = true;
  const count = statements;
  await assert.rejects(async () => settings.getGuildSettings('retry'));
  assert.equal(await settings.getGuildSettings('retry'), undefined);
  assert.equal(statements - count, 2);
});

test('the existing 30 second lifetime still refreshes a cached miss', async () => {
  const now = Date.now;
  const started = now();
  try {
    Date.now = () => started;
    assert.equal(await settings.getGuildSettings('expired'), undefined);
    await local.execute({ sql: 'INSERT INTO settings (Id) VALUES (?)', args: ['expired'] });
    Date.now = () => started + 29_999;
    assert.equal(await settings.getGuildSettings('expired'), undefined);
    Date.now = () => started + 30_000;
    assert.equal((await settings.getGuildSettings('expired'))?.Id, 'expired');
  }
  finally { Date.now = now; }
});
