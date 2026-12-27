import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createClient } from '@libsql/client';
import { DiscordAPIError, RESTJSONErrorCodes, type ChatInputCommandInteraction, type Client } from 'discord.js';
import { getTableColumns } from 'drizzle-orm';
import { getTasks } from 'node-cron';

const database = createClient({ url: 'file::memory:' });
const target = '123456789012345678';
const guildId = 'unban-test';
let unban: typeof import('../src/commands/admin/unban').unban;
let schedule: typeof import('../src/events/clientReady/temporaryBans').default;
let restore: () => void;

before(async () => {
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db, settings } = await import('../src/util/db/drizzle');
    const original = db.$client.execute;
    const { clearGuildSettings } = await import('../src/util/guild/settings');
    restore = () => {
      clearGuildSettings(guildId);
      db.$client.execute = original;
    };
    db.$client.execute = database.execute.bind(database);
    const columns = Object.values(getTableColumns(settings)).map(column => column.name);
    await database.execute(`CREATE TABLE settings (${columns.join(', ')})`);
    await database.execute(`INSERT INTO settings (Id, LogChannelId) VALUES ('${guildId}', 'log')`);
    await database.execute('CREATE TABLE temporary_bans (guildId text, userId text, expiresAt integer, createdAt integer)');
    ({ unban } = await import('../src/commands/admin/unban'));
    ({ default: schedule } = await import('../src/events/clientReady/temporaryBans'));
  }
  finally {
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
});
after(() => { restore?.(); database.close(); });
beforeEach(async () => {
  await database.execute('DELETE FROM temporary_bans');
  await database.execute(`INSERT INTO temporary_bans VALUES ('${guildId}', '${target}', 100, 0)`);
});

function setup(outcome: Error | { username: string } | null = null) {
  const messages: string[] = [];
  const logs: string[] = [];
  const replies: string[] = [];
  const log = {
    isTextBased: () => true, isSendable: () => true,
    send: async ({ content }: { content: string }) => { logs.push(content); },
  };
  const guild = {
    id: guildId, name: 'Server', available: true,
    channels: { cache: new Map([['log', log]]) },
    bans: { remove: async (id: string) => {
      assert.equal(id, target);
      if (outcome instanceof Error) throw outcome;
      return outcome && { ...outcome, send: async (content: string) => { messages.push(content); } };
    } },
    client: { users: { send: async (id: string, content: string) => {
      assert.equal(id, target);
      messages.push(content);
    } } },
  };
  const client = { guilds: { cache: new Map([[guildId, guild]]) } } as unknown as Client<true>;
  const run = async () => unban.execute({
    guild, member: { permissions: { has: () => true }, user: { tag: 'Moderator' } },
    options: { getString: () => target },
    editReply: async (content: string) => { replies.push(content); },
  } as unknown as ChatInputCommandInteraction<'cached'>, client);
  return { run, messages, logs, replies, client };
}

const pending = async () => (await database.execute('SELECT * FROM temporary_bans')).rows.length;

test('a successful unban with no cached user still confirms, sends a DM and logs the ID', async () => {
  const { run, messages, logs, replies } = setup();
  await run();
  assert.deepEqual(replies, [`Unbanned **${target}**.`]);
  assert.deepEqual(messages, ['You were unbanned from **Server**.']);
  assert.ok(logs[0]?.includes(target));
  assert.equal(await pending(), 0);
});

test('the confirmation keeps the username when it is cached', async () => {
  const { run, replies } = setup({ username: 'Member' });
  await run();
  assert.deepEqual(replies, ['Unbanned **Member**.']);
});

test('only Unknown Ban clears a stale entry without a DM or log', async () => {
  const code = RESTJSONErrorCodes.UnknownBan;
  const missing = new DiscordAPIError({ message: 'Unknown Ban', code }, code, 404, 'DELETE', '/bans', {});
  const { run, messages, logs, replies } = setup(missing);
  await run();
  assert.deepEqual(replies, ['That user is already unbanned.']);
  assert.deepEqual([...messages, ...logs], []);
  assert.equal(await pending(), 0);
});

test('other Discord failures preserve the scheduled unban for retry', async () => {
  const { run, messages, logs, replies } = setup(new Error('Unavailable'));
  await assert.rejects(run(), /Unavailable/);
  assert.deepEqual([...messages, ...logs, ...replies], []);
  assert.equal(await pending(), 1);
});

test('scheduled expiry also notifies uncached users and writes a moderation log', async () => {
  const { client, messages, logs } = setup();
  const existing = new Set(getTasks().keys());
  schedule(client);
  const job = [...getTasks().values()].find(task => !existing.has(task.id));
  assert.ok(job);
  try {
    await job.stop();
    await job.execute();
    assert.deepEqual(messages, ['Your temporary ban from **Server** expired.']);
    assert.deepEqual(logs, [`Temporary ban expired for <@${target}>.`]);
    assert.equal(await pending(), 0);
  }
  finally { await job.destroy(); }
});
