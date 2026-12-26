import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@libsql/client';
import type { RequestEventBase } from '@qwik.dev/router';
import { schema, settings } from '@sova/drizzle-schema';
import { getTableColumns } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { saveGuildSetup } from './guildSetup';
import type { Guild } from './guildSettings';
import { readReply, replyJSON } from './replyEditor';

const client = createClient({ url: 'file::memory:' });
const db = drizzle(client, { schema });
const original = globalThis.fetch;
const registrations: string[] = [];
const guild = { guild: { id: '111111111111111111' }, channels: [], roles: [] } as unknown as Guild;
const request = {
  env: { get: (key: string) => key === 'CLIENT_ID' ? '222222222222222222' : 'local' },
} as unknown as RequestEventBase;

before(async () => {
  const columns = Object.values(getTableColumns(settings)).map(column => column.name);
  await client.execute(`CREATE TABLE settings (${columns.join(', ')}, PRIMARY KEY (Id))`);
  await client.execute('CREATE TABLE custom_commands (guildId, name, description, actions, PRIMARY KEY (guildId, name))');
  globalThis.fetch = async (input, init) => {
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
