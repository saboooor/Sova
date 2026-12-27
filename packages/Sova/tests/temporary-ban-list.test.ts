import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient, type InStatement } from '@libsql/client';
import { type ChatInputCommandInteraction, type Client, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';

const database = createClient({ url: 'file::memory:' });
let tempbans: typeof import('../src/commands/admin/tempbans').tempbans;
let restore: () => void;
let reads = 0;
const userId = (index: number) => String(100000000000000000n + BigInt(index));
const now = Date.now();

before(async () => {
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db } = await import('../src/util/db/drizzle');
    const original = db.$client.execute;
    restore = () => { db.$client.execute = original; };
    Object.assign(db.$client, { execute: (statement: InStatement) => {
      reads++;
      return database.execute(statement);
    } });
    ({ tempbans } = await import('../src/commands/admin/tempbans'));
  }
  finally {
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
  await database.execute('CREATE TABLE temporary_bans (guildId text, userId text, expiresAt integer, createdAt integer)');
  for (let i = 11; i >= 0; i--) {
    await database.execute({
      sql: 'INSERT INTO temporary_bans VALUES (?, ?, ?, ?)',
      args: [i === 0 ? 'other' : 'server', userId(i), now + (i === 1 ? -60_000 : Math.floor(i / 2) * 600_000), now - 100_000],
    });
  }
});
after(() => { restore?.(); database.close(); });

async function run(page?: number, permitted = true, guildId = 'server') {
  const replies: string[] = [];
  await tempbans.execute({
    guild: { id: guildId },
    member: { permissions: { has: (permission: string) => permitted && permission === 'BanMembers' } },
    options: { getInteger: () => page },
    async editReply(payload: string | { content: string; allowedMentions: { parse: string[] } }) {
      if (typeof payload !== 'string') assert.deepEqual(payload.allowedMentions.parse, []);
      replies.push(typeof payload === 'string' ? payload : payload.content);
    },
  } as unknown as ChatInputCommandInteraction<'cached'>, {} as Client<true>);
  assert.equal(replies.length, 1);
  return replies[0]!;
}

test('registration and execution both require Ban Members', async () => {
  const command = tempbans.cmd!(new SlashCommandBuilder().setName('tempbans').setDescription(tempbans.description)).toJSON();
  assert.equal(command.default_member_permissions, String(PermissionFlagsBits.BanMembers));
  assert.deepEqual(tempbans.flags, ['Ephemeral']);
  const before = reads;
  assert.match(await run(1, false), /Ban Members/);
  assert.match(await run(Number.MAX_SAFE_INTEGER), /valid page/);
  assert.equal(reads, before);
});

test('scheduled unbans are guild-scoped and sorted by expiry then ID with no pings', async () => {
  const first = await run();
  assert.ok(first.length < 2000);
  assert.equal(first.match(/<@/g)?.length, 10);
  assert.ok(!first.includes(userId(0)) && !first.includes(userId(11)));
  assert.ok(first.indexOf(userId(1)) < first.indexOf(userId(2)));
  assert.ok(first.indexOf(userId(2)) < first.indexOf(userId(3)));
  assert.ok(first.includes(`<t:${Math.floor((now + 600_000) / 1000)}:R>`));
  assert.match(first, /Pending removal/);
  assert.match(first, /tempbans page:2/);
  const second = await run(2);
  assert.equal(second.match(/<@/g)?.length, 1);
  assert.ok(second.includes(userId(11)));
  assert.doesNotMatch(second, /Next page/);
});

test('empty guilds and out-of-range pages have distinct responses', async () => {
  assert.match(await run(1, true, 'empty'), /No automatic unbans/);
  assert.match(await run(3), /return to page 1/);
});
