import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@libsql/client';
import { type Client, type Interaction, MessageFlags } from 'discord.js';

const local = createClient({ url: 'file::memory:' });
let runCommand: typeof import('../src/events/interactionCreate/GuildCommand').default;
let restore: () => void;

before(async () => {
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db } = await import('../src/util/db/drizzle');
    const execute = db.$client.execute;
    restore = () => { db.$client.execute = execute; };
    db.$client.execute = local.execute.bind(local);
    ({ default: runCommand } = await import('../src/events/interactionCreate/GuildCommand'));
  }
  finally {
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
  await local.execute('CREATE TABLE custom_commands (guildId, name, description, actions, PRIMARY KEY (guildId, name))');
});
after(() => { restore(); local.close(); });

const channelId = '333333333333333333';
const privateReply = { type: 1, content: 'Only for the caller', ephemeral: true };
const publicReply = { type: 1, content: 'Everyone' };
const payload = (content: string) => ({ content, embeds: undefined, allowedMentions: { parse: [] } });

async function run(actions: unknown[]) {
  await local.execute({
    sql: 'INSERT OR REPLACE INTO custom_commands VALUES (?, ?, ?, ?)',
    args: ['server', 'sample', 'Test', JSON.stringify(actions)],
  });
  const calls: [string, unknown][] = [];
  const record = (kind: string) => async (data: unknown) => { calls.push([kind, data]); };
  const channel = (name: string) => ({ isTextBased: () => true, isSendable: () => true, send: record(name) });
  await runCommand({} as Client, {
    isChatInputCommand: () => true, inCachedGuild: () => true, commandGuildId: 'server', guildId: 'server', commandName: 'sample',
    guild: { id: 'server', channels: { cache: new Map([[channelId, channel('other')]]) } },
    channel: channel('here'), reply: record('reply'), deferReply: record('defer'), editReply: record('edit'), followUp: record('follow'),
  } as unknown as Interaction);
  return calls;
}

test('a conflicting saved action stops the entire command with a private explanation', async () => {
  for (const target of ['sameChannel', channelId]) {
    const calls = await run([{ ...publicReply, channelId: 'sameChannel' }, { ...privateReply, channelId: target }]);
    assert.equal(calls.length, 1);
    const [method, data] = calls[0]!;
    assert.equal(method, 'reply');
    const response = data as { flags: number; content: string };
    assert.equal(response.flags, MessageFlags.Ephemeral);
    assert.match(response.content, /private/i);
    assert.ok(!response.content.includes(privateReply.content));
  }
});

test('the first interaction reply and each follow-up keep their own visibility', async () => {
  for (const [first, next] of [[privateReply, publicReply], [publicReply, privateReply]] as const) {
    assert.deepEqual(await run([{ ...publicReply, channelId }, first, next]), [
      ['defer', { flags: first === privateReply ? MessageFlags.Ephemeral : undefined }],
      ['other', payload(publicReply.content)],
      ['edit', payload(first.content)],
      ['follow', { ...payload(next.content), flags: next === privateReply ? MessageFlags.Ephemeral : undefined }],
    ]);
  }
});

test('public channel-only commands finish with a private acknowledgement', async () => {
  assert.deepEqual(await run([{ ...publicReply, ephemeral: false, channelId: 'sameChannel' }]), [
    ['defer', { flags: MessageFlags.Ephemeral }],
    ['here', payload(publicReply.content)],
    ['edit', 'Done.'],
  ]);
});
