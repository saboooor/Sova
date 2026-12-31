import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient, type InStatement } from '@libsql/client';
import { getTableColumns } from 'drizzle-orm';
import { DiscordAPIError, RESTJSONErrorCodes, type AttachmentBuilder, type Client, type GuildMember, type Message } from 'discord.js';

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
    member: { permissions: { has: () => false } }, components: [], messageSnapshots: new Map(),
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

test('a draft never sends after delivery is switched off, even if the active template was cached', async () => {
  const { default: memberMessage } = await import('../src/util/guild/memberMessage');
  const id = 'message-draft';
  const template = { components: [{ type: 10, content: 'Hello {USER TAG}' }] };
  let sends = 0;
  const member = {
    id: 'member', user: { username: 'User' },
    guild: { id, systemChannel: { send: async () => { sends++; } } },
  } as unknown as GuildMember;
  await local.execute({
    sql: 'INSERT INTO settings (Id, LeaveJoinMessage) VALUES (?, ?)',
    args: [id, JSON.stringify({ join: { message: template } })],
  });
  await memberMessage(member, 'join');
  assert.equal(sends, 1);
  const disabled = { message: false, draft: template };
  await local.execute({
    sql: 'UPDATE settings SET LeaveJoinMessage = ? WHERE Id = ?',
    args: [JSON.stringify({ join: disabled, leave: disabled }), id],
  });
  await memberMessage(member, 'join');
  await memberMessage(member, 'leave');
  assert.equal(sends, 1);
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

async function shortenerCase(id: string) {
  const { default: shorten } = await import('../src/events/messageCreate/shortener');
  await local.execute({ sql: 'INSERT INTO settings (Id, ShortenAfterLines) VALUES (?, 2)', args: [id] });
  const threshold = (value: number) => local.execute({ sql: 'UPDATE settings SET ShortenAfterLines = ? WHERE Id = ?', args: [value, id] });
  const events: string[] = [];
  const options = {
    afterSend: async () => {},
    beforeFetch: () => {},
    beforeDelete: () => {},
  };
  const member = { permissions: { has: () => false } };
  const original = {
    id: 'original', guild: { id }, inGuild: () => true, member, author: { id: 'author', bot: false, toString: () => '<@author>' },
    content: 'before\nsecond line 👋', editedTimestamp: null as number | null,
    attachments: new Map(), stickers: new Map(), components: [], messageSnapshots: new Map(),
    pinned: false, hasThread: false, deletable: true,
    delete: async () => { options.beforeDelete(); events.push('delete original'); },
  };
  const remote = { ...original };
  const channel = {
    id: 'channel',
    messages: {
      fetch: async ({ message, force, cache }: { message: string; force: boolean; cache: boolean }) => {
        assert.deepEqual({ message, force, cache }, { message: original.id, force: true, cache: false });
        events.push('verify');
        options.beforeFetch();
        return { ...remote, channel };
      },
    },
    send: async (payload: { files: AttachmentBuilder[]; allowedMentions: unknown }) => {
      events.push('send');
      assert.deepEqual(payload.allowedMentions, { parse: [] });
      assert.equal(payload.files[0]?.name, 'message.txt');
      assert.equal(payload.files[0]?.attachment.toString(), 'before\nsecond line 👋');
      await options.afterSend();
      return { delete: async () => { events.push('undo upload'); } };
    },
  };
  const run = () => shorten({} as Client, Object.assign(original, { channel }) as unknown as Message);
  return { events, original, remote, run, threshold, options };
}

test('the shortener verifies the same text before posting and again before deleting', async () => {
  const { events, run } = await shortenerCase('same-text');
  await run();
  assert.deepEqual(events, ['verify', 'send', 'verify', 'delete original']);
});

test('an edit already visible on Discord prevents the old text from being posted', async () => {
  const { events, run, remote } = await shortenerCase('changed-before');
  remote.content = 'updated';
  await run();
  assert.deepEqual(events, ['verify']);
});

for (const change of ['text', 'timestamp', 'attachment', 'local', 'pinned', 'permissions', 'thread', 'off', 'threshold'] as const) {
  test(`the shortener keeps the source and removes the uploaded copy after a change to ${change}`, async () => {
    const { events, options, original, remote, run, threshold } = await shortenerCase('changed-' + change);
    options.afterSend = async () => {
      switch (change) {
      case 'text': remote.content = 'new\nversion'; break;
      case 'timestamp': remote.editedTimestamp = 123; break;
      case 'attachment': remote.attachments = new Map([['id', {}]]); break;
      case 'local': original.content = 'gateway edit'; break;
      case 'pinned': remote.pinned = true; break;
      case 'permissions': remote.member = { permissions: { has: () => true } }; break;
      case 'thread': remote.hasThread = true; break;
      case 'off': await threshold(0); break;
      case 'threshold': await threshold(3); break;
      }
    };
    await run();
    assert.deepEqual(events.filter(event => event !== 'verify'), ['send', 'undo upload']);
  });
}

for (const timing of ['before', 'during'] as const) {
  test(`a user deletion ${timing} the upload leaves no copy`, async () => {
    const { events, options, run } = await shortenerCase('deleted-' + timing);
    const missing = () => {
      const code = RESTJSONErrorCodes.UnknownMessage;
      throw new DiscordAPIError({ message: 'Unknown Message', code }, code, 404, 'GET', '/messages', {});
    };
    if (timing === 'before') options.beforeFetch = missing;
    else options.afterSend = async () => { options.beforeFetch = missing; };
    await run();
    assert.deepEqual(events, timing === 'before' ? ['verify'] : ['verify', 'send', 'verify', 'undo upload']);
  });
}

test('an edit arriving during the final REST request wins over its older response', async () => {
  const { events, options, original, run } = await shortenerCase('gateway-during-rest');
  options.afterSend = async () => {
    options.beforeFetch = () => { original.content = 'edited again'; };
  };
  await run();
  assert.deepEqual(events, ['verify', 'send', 'verify', 'undo upload']);
});

test('a failed recheck removes the copy, never the original', async () => {
  const { events, options, run } = await shortenerCase('verification-failed');
  options.afterSend = async () => { options.beforeFetch = () => { throw new Error('offline'); }; };
  await assert.rejects(run(), /offline/);
  assert.deepEqual(events, ['verify', 'send', 'verify', 'undo upload']);
});

test('a failed deletion still removes the upload', async () => {
  const { events, options, run } = await shortenerCase('deletion-failed');
  options.beforeDelete = () => { throw new Error('missing permission'); };
  await assert.rejects(run(), /missing permission/);
  assert.deepEqual(events.filter(event => event !== 'verify'), ['send', 'undo upload']);
});

test('ineligible and below-threshold messages cost no extra Discord calls', async () => {
  const { events, run, original, threshold } = await shortenerCase('not-shortened');
  for (const level of [-1, 0, 3]) {
    await threshold(level);
    await run();
  }
  await threshold(2);
  original.pinned = true;
  await run();
  original.pinned = false;
  original.hasThread = true;
  await run();
  assert.deepEqual(events, []);
});
