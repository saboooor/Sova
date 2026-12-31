import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@libsql/client';
import type { RequestEventBase } from '@qwik.dev/router';
import { schema, settings } from '@sova/drizzle-schema';
import { getTableColumns } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { loadGuildSetup, saveGuildSetup } from './guildSetup';
import type { Guild } from './guildSettings';
import { actionJSONLimit, formatActions, readReply, replyJSON } from './replyEditor';

const client = createClient({ url: 'file::memory:' });
const db = drizzle(client, { schema });
const original = globalThis.fetch;
const registrations: string[] = [];
const channelId = '333333333333333333';
const guild = { guild: { id: '111111111111111111' }, channels: [{ id: channelId }], roles: [] } as unknown as Guild;
let discordRequests = 0;
const request = {
  env: { get: (key: string) => key === 'CLIENT_ID' ? '222222222222222222' : 'local' },
} as unknown as RequestEventBase;

before(async () => {
  const columns = Object.values(getTableColumns(settings)).map(column => column.name);
  await client.execute(`CREATE TABLE settings (${columns.join(', ')}, PRIMARY KEY (Id))`);
  await client.execute('CREATE TABLE custom_commands (guildId, name, description, actions, PRIMARY KEY (guildId, name))');
  await client.execute('CREATE TABLE reaction_roles (guildId, channelId, messageId, emoji, roleId, toggle, silent)');
  globalThis.fetch = async (input, init) => {
    discordRequests++;
    assert.match(String(input), /^https:\/\/discord\.com\/api\/v10\/applications\//);
    if (init?.method === 'POST') registrations.push(JSON.parse(String(init.body)).name);
    return Response.json([]);
  };
});
after(() => { globalThis.fetch = original; client.close(); });

async function save(name: string, fields: Record<string, unknown>) {
  await saveGuildSetup(request, db, guild, { section: 'custom-commands', name, description: 'Reply', ...fields });
  const row = await db.query.customCommands.findFirst({ where: (table, { eq }) => eq(table.name, name) });
  return row?.actions;
}

async function command(name: string) {
  const setup = await loadGuildSetup(db, guild.guild.id);
  return setup.customCommands.find(entry => entry.name === name);
}

test('switching editors preserves text, Unicode and visibility including existing public replies', () => {
  assert.deepEqual(readReply(''), { content: '', isPublic: false });
  assert.deepEqual(readReply('[{"type":1,"content":"Hello"}]'), { content: 'Hello', isPublic: true });
  const content = '  "Hello" 👋\nLine two \\  ';
  for (const isPublic of [true, false]) {
    assert.deepEqual(readReply(replyJSON(content, isPublic)), { content, isPublic });
  }
});

test('switching to simple replies cannot drop extra fields, embeds or additional actions', () => {
  const action = { type: 1, content: 'Hello' };
  for (const value of [
    [], [null], [action, { type: 2, ms: 100 }], [{ ...action, channelId: 'sameChannel' }],
    [{ ...action, embeds: [{ title: 'Welcome' }] }], [{ ...action, ephemeral: 'false' }],
    [{ ...action, futureField: true }], [{ type: 2, ms: 500 }],
  ]) assert.equal(readReply(JSON.stringify(value)), undefined);
  assert.equal(readReply('[{"type":1'), undefined);
});

test('saving replies reuses the bot action format and only publishes on explicit selection', async () => {
  const content = 'Welcome "friend"!\nSee #rules.';
  assert.deepEqual(await save('welcome', { reply: content }), [{ type: 1, content, ephemeral: true }]);
  assert.deepEqual(await save('hello', { reply: content, publicReply: 'on' }), [{ type: 1, content, ephemeral: false }]);
  assert.ok(registrations.includes('welcome') && registrations.includes('hello'));
});

test('invalid or ambiguous replies fail before registration, and advanced JSON still works', async () => {
  const actions = [{ type: 2, ms: 50 }, { type: 1, content: 'Ready' }];
  for (const input of [{ reply: '  ' }, { reply: 'x'.repeat(2001) }, { reply: 'reply', actions: JSON.stringify(actions) }]) {
    await assert.rejects(save('invalid', input), /reply/);
  }
  assert.ok(!registrations.includes('invalid'));
  assert.deepEqual(await save('advanced', { actions: JSON.stringify(actions) }), actions);
});

test('form line endings preserve a full-length multiline reply', async () => {
  const content = 'x\n'.repeat(999) + 'ok';
  const reply = content.replaceAll('\n', '\r\n');
  assert.deepEqual(await save('multiline', { reply }), [{ type: 1, content, ephemeral: true }]);
});

test('private messages cannot be posted to a channel or replace a saved command', async () => {
  const originalActions = await save('private', { reply: 'Original' });
  const revision = (await command('private'))!.revision;
  const before = discordRequests;
  for (const target of [channelId, 'sameChannel']) {
    const actions = [
      { type: 1, content: 'Before' },
      { type: 1, embeds: [{ title: 'Private' }], ephemeral: true, channelId: target },
    ];
    await assert.rejects(save('private', { revision, actions: JSON.stringify(actions) }), /private.*channelId/i);
  }
  assert.equal(discordRequests, before);
  const row = await db.query.customCommands.findFirst({ where: (table, { eq }) => eq(table.name, 'private') });
  assert.deepEqual(row?.actions, originalActions);
});

test('private replies can accompany separate public channel posts', async () => {
  const actions = [
    { type: 1, content: 'Private', ephemeral: true },
    { type: 1, content: 'Here', channelId: 'sameChannel' },
    { type: 1, content: 'Elsewhere', channelId, ephemeral: false },
  ];
  assert.deepEqual(await save('mixed', { actions: JSON.stringify(actions) }), actions);
});

test('creating a duplicate cannot replace a command, even with different casing', async () => {
  const originalActions = await save('existing', { reply: 'Original' });
  const before = discordRequests;
  await assert.rejects(save(' EXISTING ', { reply: 'Overwrite' }), /already exists/i);
  assert.equal(discordRequests, before);
  assert.deepEqual((await command('existing'))?.actions, originalActions);
});

test('an old editor cannot overwrite a changed command or recreate a removed one', async () => {
  await save('edited', { reply: 'Original' });
  const revision = (await command('edited'))!.revision;
  await save('edited', { revision, reply: 'Original', description: 'New description' });
  const updated = (await command('edited'))!;
  assert.notEqual(updated.revision, revision);
  assert.equal(updated.description, 'New description');
  await assert.rejects(save('edited', { revision, reply: 'Stale' }), /changed/i);
  await assert.rejects(save('edited', { revision, operation: 'remove' }), /changed/i);
  await save('edited', { revision: updated.revision, operation: 'remove' });
  await assert.rejects(save('edited', { revision: updated.revision, reply: 'Stale' }), /removed/i);
  assert.equal(await command('edited'), undefined);
});

test('simultaneous creates or edits only register the winning change', async () => {
  for (const name of ['race-create', 'race-update']) {
    if (name === 'race-update') await save(name, { reply: 'Initial' });
    const revision = (await command(name))?.revision;
    const before = registrations.length;
    const replies = ['First', 'Second'];
    const results = await Promise.allSettled(replies.map(reply => save(name, { revision, reply })));
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const winner = results.findIndex(result => result.status === 'fulfilled');
    assert.deepEqual((await command(name))?.actions, [{ type: 1, content: replies[winner], ephemeral: true }]);
    assert.deepEqual(registrations.slice(before), [name]);
  }
});

test('a change during a Discord lookup survives both saving and removing', async () => {
  for (const operation of ['save', 'remove']) {
    const name = 'delayed-' + operation;
    await save(name, { reply: 'Initial' });
    const revision = (await command(name))!.revision;
    const lookup = globalThis.fetch;
    const actions = [{ type: 1, content: 'Newer', ephemeral: true }];
    let changed = false;
    try {
      globalThis.fetch = async (input, init) => {
        if (!changed) {
          changed = true;
          await client.execute({ sql: 'UPDATE custom_commands SET actions = ? WHERE name = ?', args: [JSON.stringify(actions), name] });
        }
        return lookup(input, init);
      };
      await assert.rejects(save(name, { revision, operation, reply: 'Stale' }), /changed/i);
    }
    finally { globalThis.fetch = lookup; }
    assert.deepEqual((await command(name))?.actions, actions);
  }
});

test('a failed registration can be retried from the saved command', async t => {
  const lookup = globalThis.fetch;
  t.mock.method(console, 'error', () => {});
  try {
    globalThis.fetch = async (input, init) => init?.method === 'POST'
      ? Response.json({ message: 'Unavailable' }, { status: 503 })
      : lookup(input, init);
    await assert.rejects(save('retry', { reply: 'Saved' }), /saved.*retry/i);
  }
  finally { globalThis.fetch = lookup; }
  const saved = (await command('retry'))!;
  assert.deepEqual(await save('retry', { revision: saved.revision, reply: 'Saved' }), saved.actions);
  assert.ok(registrations.includes('retry'));
});

test('full-length advanced actions survive formatting and another save', async () => {
  const last = { type: 1, content: '' };
  const actions = [{ type: 1, content: 'x'.repeat(2000) }, { type: 1, content: 'y'.repeat(2000) }, last];
  last.content = 'z'.repeat(actionJSONLimit - JSON.stringify(actions).length);
  assert.equal(JSON.stringify(actions).length, actionJSONLimit);
  await save('long', { actions: JSON.stringify(actions) });
  const saved = (await command('long'))!;
  const formatted = formatActions(saved.actions);
  assert.equal(formatted.length, actionJSONLimit);
  assert.deepEqual(await save('long', { actions: formatted, revision: saved.revision }), actions);
  await assert.rejects(save('large', { actions: formatted + ' ' }), /6,000/);
  await assert.rejects(save('blank', { actions: '[{"type":1,"content":"    "}]' }), /message action/);
});
