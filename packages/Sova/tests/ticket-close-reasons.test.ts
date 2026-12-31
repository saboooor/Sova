import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@libsql/client';
import { ChannelType, type ChatInputCommandInteraction, type Client, Collection, type GuildMember, SlashCommandBuilder } from 'discord.js';

const local = createClient({ url: 'file::memory:' });
let close: typeof import('../src/commands/tickets/close').close;
let restore: () => void;

before(async () => {
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db } = await import('../src/util/db/drizzle');
    const execute = db.$client.execute;
    restore = () => { db.$client.execute = execute; };
    db.$client.execute = local.execute.bind(local);
    ({ close } = await import('../src/commands/tickets/close'));
  }
  finally {
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
  await local.execute('CREATE TABLE tickets (channelId text, guildId text, openerId text, users text, closed integer, voiceId text)');
  await local.execute('CREATE TABLE settings (Id text, LeaveJoinMessage text, Tickets text, VoiceChats text, Suggestions text, AuditLogs text, Reactions text, LogChannelId text, ShortenAfterLines integer)');
});
after(() => { restore?.(); local.close(); });

async function finish(id: string, reason: string | null, mode = 'buttons', actor = 'opener') {
  await local.execute({ sql: 'INSERT INTO tickets VALUES (?, ?, ?, ?, 0, NULL)', args: [id, id, 'opener', JSON.stringify(['opener', 'guest'])] });
  await local.execute({ sql: 'INSERT INTO settings (Id, Tickets) VALUES (?, ?)', args: [id, JSON.stringify({ mode, logChannelId: 'log' })] });
  const panels: string[] = [];
  const logs: string[] = [];
  const dms: string[] = [];
  const replies: string[] = [];
  const log = {
    isSendable: () => true, isTextBased: () => true, send: async (payload: unknown) => logs.push(JSON.stringify(payload)),
  };
  const guild = {
    id, members: { cache: new Map() }, channels: { cache: new Map<string, unknown>([['log', log]]) },
    client: { user: { id: 'bot' }, users: { fetch: async () => ({ send: async (payload: unknown) => dms.push(JSON.stringify(payload)) }) } },
  };
  const channel = {
    id, guildId: id, name: 'ticket-1', type: ChannelType.GuildText, isThread: () => false,
    permissionOverwrites: { cache: new Map() }, messages: { fetch: async () => new Collection() },
    async edit({ name }: { name: string }) { this.name = name; },
    async send(payload: unknown) { panels.push(JSON.stringify(payload)); return { react: async () => {} }; },
  };
  const member = { id: actor, guild, permissions: { has: () => false }, toString: () => '<@opener>' };
  if (actor === 'bot') {
    const { default: onLeave } = await import('../src/events/guildMemberRemove/closeticket');
    Object.assign(guild.members, { me: member });
    guild.channels.cache.set(id, Object.assign(channel, { isTextBased: () => true, isSendable: () => true }));
    await onLeave({} as Client, { id: 'opener', guild } as unknown as GuildMember);
  }
  else await close.execute({
    member, channel, options: { getString: () => reason }, editReply: async (value: string) => replies.push(value),
  } as unknown as ChatInputCommandInteraction<'cached'>, {} as Client<true>);
  return { panels, logs, dms, replies };
}

test('the optional reason is bounded and disclosed to the caller as shared', () => {
  const command = close.cmd!(new SlashCommandBuilder().setName('close').setDescription(close.description)).toJSON();
  const option = command.options?.[0];
  assert.ok(option && 'max_length' in option);
  assert.equal(option.max_length, 1024);
  assert.equal(option.required, false);
  assert.match(option.description, /participants/);
});

test('the panel, staff log and every participant receive the reason in both ticket modes', async () => {
  for (const mode of ['buttons', 'reactions']) {
    const { panels, logs, dms, replies } = await finish(mode, '  Resolved on call  ', mode);
    assert.deepEqual(replies, ['Ticket closed.']);
    assert.equal(panels.length, 1);
    assert.equal(logs.length, 1);
    assert.equal(dms.length, 2);
    for (const payload of [...panels, ...logs, ...dms]) {
      assert.match(payload, /Reason/);
      assert.match(payload, /Resolved on call/);
    }
  }
});

test('empty reasons preserve the original notification and nonparticipants cannot close', async () => {
  const empty = await finish('empty', '   ');
  assert.doesNotMatch(empty.logs[0]!, /Reason/);
  const denied = await finish('denied', 'Not allowed', 'buttons', 'outsider');
  assert.match(denied.replies[0]!, /Only the ticket opener/);
  assert.deepEqual([...denied.panels, ...denied.logs, ...denied.dms], []);
});

test('automatic closure after departure explains what happened', async () => {
  const result = await finish('departure', null, 'buttons', 'bot');
  assert.match(result.logs[0]!, /ticket opener left the server/);
  assert.match(result.dms[0]!, /ticket opener left the server/);
});
