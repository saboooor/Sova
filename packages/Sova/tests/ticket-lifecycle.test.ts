import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient, type InStatement } from '@libsql/client';
import { ChannelType, type Client, Collection, type GuildMember, type GuildTextBasedChannel } from 'discord.js';
import { createLogger } from 'winston';

const local = createClient({ url: 'file::memory:' });
const previousLogger = global.logger;
let restore: () => void;
let statements = 0;
let openTicket: typeof import('../src/util/tickets/openTicket').default;
let manageTicket: typeof import('../src/util/tickets/manageTicket').default;

before(async () => {
  global.logger = createLogger({ silent: true });
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db } = await import('../src/util/db/drizzle');
    const execute = db.$client.execute;
    restore = () => { db.$client.execute = execute; };
    Object.assign(db.$client, {
      execute(statement: InStatement) {
        statements++;
        return local.execute(statement);
      },
    });
    ({ default: openTicket } = await import('../src/util/tickets/openTicket'));
    ({ default: manageTicket } = await import('../src/util/tickets/manageTicket'));
  }
  finally {
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
  await local.execute('CREATE TABLE settings (Id text PRIMARY KEY, LeaveJoinMessage text, Tickets text, VoiceChats text, Suggestions text, AuditLogs text, Reactions text, LogChannelId text, ShortenAfterLines integer)');
  await local.execute('CREATE TABLE tickets (channelId text PRIMARY KEY, guildId text, openerId text, users text, closed integer DEFAULT 0, voiceId text)');
  await local.execute('CREATE TABLE ticket_counters (guildId text PRIMARY KEY, count integer NOT NULL)');
  await local.execute('CREATE UNIQUE INDEX one_open_ticket ON tickets(guildId, openerId) WHERE closed = 0');
});

after(() => {
  global.logger = previousLogger;
  restore?.();
  local.close();
});

async function fixture(id: string, mode = 'reactions') {
  const config = { mode, numbered: false, mention: 'here', logChannelId: 'logs' };
  await local.execute({ sql: 'INSERT INTO settings (Id, Tickets) VALUES (?, ?)', args: [id, JSON.stringify(config)] });
  const state = {
    created: 0, deleted: 0, rejectSend: false, rejectReaction: 0, rejectEdit: false,
    panels: [] as string[], reactions: [] as string[], edits: [] as string[], dms: [] as string[], logs: [] as string[],
  };
  const channel = {
    id, guildId: id, name: 'ticket-alice', type: ChannelType.GuildText, isThread: () => false, isTextBased: () => true,
    toString: () => `<#${id}>`,
    permissionOverwrites: { cache: new Map() },
    permissionsFor: () => ({ has: () => true }),
    messages: { fetch: async () => new Collection() },
    async edit({ name }: { name: string }) { this.name = name; },
    async delete() { state.deleted++; },
    async send(payload: unknown) {
      if (state.rejectSend) throw new Error('Cannot send panel');
      state.panels.push(JSON.stringify(payload));
      return {
        async react(emoji: string) {
          state.reactions.push(emoji);
          if (state.reactions.length === state.rejectReaction) throw new Error('Cannot add reactions');
        },
        async edit(value: unknown) {
          if (state.rejectEdit) throw new Error('Cannot edit the panel');
          state.edits.push(JSON.stringify(value));
        },
      };
    },
  };
  const logs = {
    isSendable: () => true, isTextBased: () => true,
    send: async (payload: unknown) => state.logs.push(JSON.stringify(payload)),
  };
  const guild = {
    id, available: true,
    members: { me: { permissions: { has: () => true } }, cache: new Map() },
    channels: {
      cache: new Map<string, unknown>([['logs', logs], [id, channel]]),
      async create() { state.created++; return channel; },
      async fetch() { return channel; },
    },
    client: { user: { id: 'bot' }, users: { fetch: async () => ({
      send: async (payload: unknown) => state.dms.push(JSON.stringify(payload)),
    }) } },
  };
  const member = {
    id: 'opener', user: { username: 'Alice' }, guild, permissions: { has: () => false }, toString: () => '<@opener>',
  } as unknown as GuildMember;
  const record = async () => (await local.execute({ sql: 'SELECT * FROM tickets WHERE channelId = ?', args: [id] })).rows[0];
  const manage = (action: 'close' | 'reopen') => manageTicket(member, channel as unknown as GuildTextBasedChannel, action);
  return { member, channel, guild, state, record, manage };
}

test('a failed first or second reaction adds buttons to the existing message without another ping', async () => {
  for (const failAt of [1, 2]) {
    const id = `reaction-${failAt}`;
    const { member, state, record } = await fixture(id);
    state.rejectReaction = failAt;
    assert.match(await openTicket(member, 'Ticket description'), /ready/);
    assert.equal(state.deleted, 0);
    assert.equal((await record())?.closed, 0);
    assert.equal(state.panels.length, 1);
    assert.match(state.panels[0]!, /Ticket description/);
    assert.equal(state.edits.length, 1);
    const patch = JSON.parse(state.edits[0]!);
    assert.deepEqual(patch.allowedMentions, { parse: [] });
    assert.equal(patch.content, undefined);
    assert.equal(patch.embeds, undefined);
    assert.deepEqual(patch.components[0].components.map((button: { custom_id: string }) => button.custom_id),
      ['close_ticket', 'voiceticket_create']);
    assert.match(await openTicket(member), /already have an open ticket/);
    assert.equal(state.created, 1);
  }
});

test('a saved ticket survives an unavailable panel or fallback edit and gives the opener a usable link', async () => {
  for (const failure of ['send', 'edit']) {
    const { member, state, record } = await fixture(failure);
    state.rejectSend = failure === 'send';
    state.rejectEdit = failure === 'edit';
    state.rejectReaction = 2;
    const reply = await openTicket(member, 'Private request');
    assert.ok(reply.includes(`<#${failure}>`));
    assert.match(reply, /controls/);
    assert.doesNotMatch(reply, /Private request/);
    assert.equal(state.deleted, 0);
    assert.equal((await record())?.openerId, 'opener');
  }
});

test('failure to register the ticket still cleans up the newly created channel', async () => {
  const { member, state, record } = await fixture('insert-failed');
  await local.execute(`CREATE TRIGGER fail_registration BEFORE INSERT ON tickets WHEN NEW.guildId = 'insert-failed'
    BEGIN SELECT RAISE(FAIL, 'unavailable'); END`);
  await assert.rejects(openTicket(member));
  assert.equal(state.created, 1);
  assert.equal(state.deleted, 1);
  assert.equal(state.panels.length, 0);
  assert.equal(await record(), undefined);
});

test('failed controls do not hide a completed close, its notifications, or a reopen', async () => {
  const { member, state, record, manage } = await fixture('close-reopen', 'buttons');
  await openTicket(member);
  state.rejectSend = true;
  const closed = await manage('close');
  assert.match(closed, /closed.*controls/i);
  const { default: commands } = await import('../src/lists/cmds');
  const recovery = [...closed.matchAll(/\/([\w-]+)/g)].map(match => match[1]!);
  assert.deepEqual(recovery, ['open', 'delete']);
  for (const name of recovery) assert.equal(commands.get(name)?.category, 'tickets', `Unknown ticket command /${name}`);
  assert.equal((await record())?.closed, 1);
  assert.equal(state.logs.length, 1);
  assert.equal(state.dms.length, 1);
  assert.match(state.logs[0]!, /Closed closed-alice/);
  assert.match(await manage('reopen'), /reopened.*controls/i);
  assert.equal((await record())?.closed, 0);
  assert.equal(state.deleted, 0);
});

test('working reaction panels send once without extra controls', async () => {
  const { member, state, manage } = await fixture('ok');
  await openTicket(member);
  assert.equal(await manage('close'), 'Ticket closed.');
  assert.equal(await manage('reopen'), 'Ticket reopened.');
  assert.equal(state.panels.length, 3);
  assert.equal(state.edits.length, 0);
  assert.deepEqual(state.reactions, ['🔒', '🔊', '🔓', '⛔', '🔒', '🔊']);
});

async function departureFixture(id: string) {
  const ticket = await fixture(id);
  const { guild, member } = ticket;
  Object.assign(guild.members.me, { id: 'bot', guild, toString: () => '<@bot>' });
  const { default: onLeave } = await import('../src/events/guildMemberRemove/closeticket');
  return { ...ticket, leave: () => onLeave({} as Client, member) };
}

for (const action of ['create', 'reopen']) {
  test(`a departure during ${action} closes the ticket once after the channel change finishes`, async () => {
    const { member, guild, channel, state, manage, record, leave } = await departureFixture('leave-' + action);
    const started = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    if (action === 'create') {
      const create = guild.channels.create;
      guild.channels.create = async () => {
        started.resolve();
        await finish.promise;
        return create();
      };
    }
    else {
      await openTicket(member);
      await manage('close');
      const edit = channel.edit.bind(channel);
      channel.edit = async options => {
        started.resolve();
        await finish.promise;
        await edit(options);
      };
    }
    const previous = state.logs.length;
    const opening = action === 'create' ? openTicket(member) : manage('reopen');
    await started.promise;
    const leaving = leave();
    finish.resolve();
    await Promise.all([opening, leaving]);
    assert.equal((await record())?.closed, 1);
    assert.equal(channel.name, 'closed-alice');
    assert.equal(state.created, 1);
    assert.equal(state.logs.length, previous + 1);
    assert.equal(state.dms.length, previous + 1);
    assert.match(state.logs.at(-1)!, /ticket opener left the server/);
  });
}

test('a departure can close an uncached ticket without duplicate notifications', async () => {
  const { member, guild, channel, state, record, leave } = await departureFixture('leave-uncached');
  await openTicket(member);
  guild.channels.cache.delete(channel.id);
  await Promise.all([leave(), leave()]);
  assert.equal((await record())?.closed, 1);
  assert.equal(state.logs.length, 1);
  assert.equal(state.dms.length, 1);
});

test('a departure ignores a mismatched channel and a failed lookup can be retried', async () => {
  const { member, guild, channel, state, record, leave } = await departureFixture('leave-retry');
  await openTicket(member);
  for (const mismatch of [{ guildId: 'elsewhere' }, { id: 'another-ticket' }, { type: ChannelType.GuildVoice }]) {
    guild.channels.cache.set(channel.id, { ...channel, ...mismatch });
    await leave();
    assert.equal((await record())?.closed, 0);
  }
  guild.channels.cache.delete(channel.id);
  const fetch = guild.channels.fetch;
  guild.channels.fetch = async () => { throw new Error('Channel fetch failed'); };
  await assert.rejects(leave(), /Channel fetch failed/);
  assert.equal((await record())?.closed, 0);
  assert.equal(state.logs.length, 0);
  assert.equal(state.dms.length, 0);

  guild.channels.fetch = fetch;
  await leave();
  assert.equal((await record())?.closed, 1);
  assert.equal(state.logs.length, 1);
  assert.equal(state.dms.length, 1);
});

async function autoCloseFixture(id: string) {
  const ticket = await fixture(id);
  const { guild, member, channel } = ticket;
  await openTicket(member);
  const enable = (autoClose: boolean) => local.execute({
    sql: 'UPDATE settings SET Tickets = ? WHERE Id = ?',
    args: [JSON.stringify({ autoClose, logChannelId: 'logs' }), id],
  });
  await enable(true);
  Object.assign(guild.members.me, { id: 'bot', guild, toString: () => '<@bot>' });
  const client = { guilds: { cache: new Map([[id, guild]]) } } as unknown as Client<true>;
  const clock = { lastMessage: Date.now() - 90_000_000, checks: 0 };
  Object.assign(channel.messages, {
    async fetch({ limit }: { limit: number }) {
      if (limit !== 1) return new Collection();
      clock.checks++;
      return new Collection([['last', { createdTimestamp: clock.lastMessage }]]);
    },
  });
  const { closeInactiveTickets } = await import('../src/events/clientReady/autoclose');
  return { ...ticket, clock, enable, sweep: () => closeInactiveTickets(client) };
}

for (const change of ['reply', 'disabled']) {
  test(`queued automatic closes recheck the ticket after a change (${change})`, async () => {
    const { default: runSerially } = await import('../src/util/guild/runSerially');
    const { ticketKey } = await import('../src/util/tickets/openTicket');
    const { channel, clock, enable, record, state, sweep } = await autoCloseFixture(change);
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    channel.isThread = () => { entered.resolve(); return false; };
    const busy = runSerially(ticketKey(change, 'opener'), () => release.promise);
    const checking = sweep();
    try {
      await entered.promise;
      if (change === 'reply') clock.lastMessage = Date.now();
      else await enable(false);
    }
    finally {
      release.resolve();
      await Promise.all([busy, checking]);
    }
    assert.equal((await record())?.closed, 0, change);
    assert.equal(state.panels.length, 1);
    assert.deepEqual(state.dms, []);
    assert.deepEqual(state.logs, []);
  });
}

test('a daily sweep closes a genuinely idle ticket only once with a reason', async () => {
  const { clock, record, state, sweep } = await autoCloseFixture('idle');
  await sweep();
  await sweep();
  assert.equal((await record())?.closed, 1);
  assert.equal(clock.checks, 1);
  assert.equal(state.logs.length, 1);
  assert.match(state.logs[0]!, /No activity for at least 24 hours/);
  assert.equal(state.dms.length, 1);
});

test('a failed or ambiguous last-message lookup leaves the ticket open', async () => {
  const { channel, clock, record, state, sweep } = await autoCloseFixture('no-history');
  clock.lastMessage = Number.NaN;
  await sweep();
  assert.equal((await record())?.closed, 0);
  channel.messages.fetch = async () => { throw new Error('History is unavailable'); };
  await sweep();
  assert.equal((await record())?.closed, 0);
  assert.deepEqual(state.dms, []);
});

test('a ticket with no history access remains open without requesting messages', async () => {
  const { channel, clock, record, sweep } = await autoCloseFixture('no-permission');
  channel.permissionsFor = () => ({ has: () => false });
  await sweep();
  assert.equal(clock.checks, 0);
  assert.equal((await record())?.closed, 0);
});

test('a message arriving during the history request prevents closing', async () => {
  const { channel, clock, record, sweep } = await autoCloseFixture('mid-fetch');
  Object.assign(channel, { lastMessageId: 'old' });
  channel.messages.fetch = async () => {
    Object.assign(channel, { lastMessageId: 'new' });
    return new Collection([['old', { id: 'old', createdTimestamp: clock.lastMessage }]]);
  };
  await sweep();
  assert.equal((await record())?.closed, 0);
});

test('one guild with 100 active tickets needs only the scan and one settings read', async () => {
  const { guild, channel, clock, enable, sweep } = await autoCloseFixture('busy');
  clock.lastMessage = Date.now();
  for (let index = 1; index < 100; index++) {
    const id = `busy-${index}`;
    guild.channels.cache.set(id, { ...channel, id });
    await local.execute({
      sql: 'INSERT INTO tickets (channelId, guildId, openerId, users) VALUES (?, ?, ?, ?)',
      args: [id, guild.id, id, JSON.stringify([id])],
    });
  }

  const active = statements;
  await sweep();
  assert.equal(clock.checks, 100);
  assert.equal(statements - active, 2);

  await enable(false);
  const disabled = statements;
  await sweep();
  assert.equal(clock.checks, 100);
  assert.equal(statements - disabled, 2);
});

test('an occupied ticket voice channel stays open until a later check finds it empty', async () => {
  const { guild, record, sweep } = await autoCloseFixture('voice');
  const members = new Set(['participant']);
  let deleted = 0;
  await local.execute({ sql: 'UPDATE tickets SET voiceId = ? WHERE channelId = ?', args: ['call', 'voice'] });
  Object.assign(guild.channels, { fetch: async () => ({
    guildId: guild.id, id: 'call', type: ChannelType.GuildVoice, members,
    async delete() { deleted++; },
  }) });
  await sweep();
  assert.equal((await record())?.closed, 0);
  assert.equal(deleted, 0);
  members.clear();
  await sweep();
  assert.equal((await record())?.closed, 1);
  assert.equal((await record())?.voiceId, null);
  assert.equal(deleted, 1);
});

test('a new reply during a voice lookup protects both channels', async () => {
  const { guild, channel, record, sweep } = await autoCloseFixture('lookup');
  let deleted = false;
  await local.execute({ sql: 'UPDATE tickets SET voiceId = ? WHERE channelId = ?', args: ['lookup-call', 'lookup'] });
  Object.assign(guild.channels, { async fetch() {
    Object.assign(channel, { lastMessageId: 'reply' });
    return {
      guildId: guild.id, id: 'lookup-call', type: ChannelType.GuildVoice, members: new Set(),
      async delete() { deleted = true; },
    };
  } });
  await sweep();
  assert.equal((await record())?.closed, 0);
  assert.equal(deleted, false);
});

test('a stale voice reference never deletes a text channel', async () => {
  const { guild, member, manage, state } = await fixture('stale');
  await openTicket(member);
  await local.execute({ sql: 'UPDATE tickets SET voiceId = ? WHERE channelId = ?', args: ['other', 'stale'] });
  Object.assign(guild.channels, { fetch: async () => ({
    guildId: guild.id, id: 'other', type: ChannelType.GuildText,
    async delete() { state.deleted++; },
  }) });
  assert.equal(await manage('close'), 'Ticket closed.');
  assert.equal(state.deleted, 0);
});

test('disabling ticket uploads skips history entirely and preserves close notifications', async () => {
  for (const mode of ['buttons', 'reactions']) {
    const id = 'off-' + mode;
    const { member, channel, state, manage } = await fixture(id, mode);
    await local.execute({
      sql: 'UPDATE settings SET Tickets = ? WHERE Id = ?',
      args: [JSON.stringify({ mode, logChannelId: 'logs', transcriptUploads: false }), id],
    });
    let history = 0;
    channel.messages.fetch = async () => { history++; return new Collection(); };
    await openTicket(member);
    assert.equal(await manage('close'), 'Ticket closed.');
    assert.equal(history, 0);
    assert.equal(state.logs.length, 1);
    assert.equal(state.dms.length, 1);
    assert.doesNotMatch(state.logs[0]!, /Transcript/);
    assert.doesNotMatch(state.dms[0]!, /Transcript/);
    assert.match(state.panels[0]!, /transcript uploads are off/i);
  }
});

for (const change of ['legacy', 'enabled', 'disabled-during-export', 'disabled-during-upload']) {
  test(`ticket transcript disclosure and final upload check (${change})`, async () => {
    const { member, channel, guild, state, manage } = await fixture(change, 'buttons');
    const setting = (value: boolean) => local.execute({
      sql: 'UPDATE settings SET Tickets = ? WHERE Id = ?',
      args: [JSON.stringify({ transcriptUploads: value, logChannelId: 'logs' }), change],
    });
    if (change !== 'legacy') await setting(true);
    Object.assign(guild, { name: 'Server', iconURL: () => null });
    Object.assign(guild.members, { async fetch() {
      if (change === 'disabled-during-export') await setting(false);
      return null;
    } });
    Object.assign(channel, { guild });
    const message = {
      id: 'message', channel, guild, content: 'Private ticket', createdAt: new Date(100),
      author: { id: 'opener', username: 'Alice', avatarURL: () => null },
      attachments: new Collection(), reactions: { cache: new Collection() },
    };
    channel.messages.fetch = async () => new Collection([['message', message]]);
    const originalFetch = globalThis.fetch;
    const uploads: string[] = [];
    try {
      globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
        uploads.push(String(init.body));
        if (change === 'disabled-during-upload') await setting(false);
        return new Response('https://example.invalid/ticket');
      }) as typeof fetch;
      await openTicket(member);
      assert.equal(await manage('close'), 'Ticket closed.');
    }
    finally { globalThis.fetch = originalFetch; }
    assert.equal(uploads.length, change === 'disabled-during-export' ? 0 : 1);
    assert.match(state.panels[0]!, /transcript\.luminescent\.dev/);
    assert.equal(state.logs.length, 1);
    assert.equal(state.dms.length, 1);
    for (const output of [...state.logs, ...state.dms]) {
      if (change.startsWith('disabled-')) assert.doesNotMatch(output, /Transcript|example\.invalid/);
      else assert.match(output, /example\.invalid/);
    }
    if (uploads.length) assert.match(uploads[0]!, /Private ticket/);
    if (change.startsWith('disabled-')) assert.doesNotMatch(state.panels[1]!, /example\.invalid/);
  });
}
