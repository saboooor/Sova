import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@libsql/client';
import { schema, settings } from '@sova/drizzle-schema';
import { ChannelType, ComponentType } from 'discord-api-types/v10';
import { getTableColumns } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { type Guild, InvalidSettings, loadGuildSettings, messageRevision, saveGuildSettings } from './guildSettings';

const client = createClient({ url: 'file::memory:' });
const db = drizzle(client, { schema });
before(async () => {
  const columns = Object.values(getTableColumns(settings)).map(column => column.name);
  await client.execute(`CREATE TABLE settings (${columns.join(', ')}, PRIMARY KEY (Id))`);
});
after(() => client.close());

function editor(id: string) {
  const guild = {
    guild: { id }, channels: [{ id: 'welcome', type: ChannelType.GuildText }], roles: [],
  } as unknown as Guild;
  const load = async () => (await loadGuildSettings(db, id))?.LeaveJoinMessage;
  const revision = async (section: 'join' | 'leave') => messageRevision((await load())?.[section]);
  const save = async (data: Record<string, unknown>) => saveGuildSettings(db, guild, {
    messageRevision: await revision(data.section === 'join' ? 'join' : 'leave'), ...data,
  });
  return { load, save, revision };
}

const welcome = [{ type: ComponentType.Container, components: [
  { type: ComponentType.TextDisplay, content: 'Hello, {USER MENTION}! 👋' },
  { type: ComponentType.MediaGallery, items: [{ media: { url: 'https://example.invalid/hello.png' } }] },
] }];
const form = { section: 'join', channel: 'welcome', components: JSON.stringify(welcome) };

test('disabling and re-enabling the welcome message retains its text, images and destination', async () => {
  const { load, save } = editor('disable');
  await save({ ...form, enabled: 'on' });
  const previous = (await load())?.join;
  assert.deepEqual(previous, { channelId: 'welcome', message: { components: welcome } });
  await save(form);
  const disabled = (await load())?.join;
  assert.deepEqual(disabled, { channelId: 'welcome', message: false, draft: { components: welcome } });
  await save({ ...form, enabled: 'on' });
  assert.deepEqual((await load())?.join, previous);
});

test('drafts can be saved, revised and explicitly cleared independently for each event', async () => {
  const { load, save } = editor('drafts');
  await Promise.all([save(form), save({ ...form, section: 'leave' })]);
  const both = await load();
  assert.deepEqual(both?.leave, { channelId: 'welcome', message: false, draft: { components: welcome } });
  assert.deepEqual(both?.join, both?.leave);
  const revised = [{ type: ComponentType.TextDisplay, content: 'Welcome 🙂' }];
  await save({ ...form, components: JSON.stringify(revised) });
  assert.deepEqual((await load())?.join, { channelId: 'welcome', message: false, draft: { components: revised } });
  await save({ ...form, components: '[]' });
  assert.deepEqual((await load())?.join, { channelId: 'welcome', message: false });
  assert.deepEqual((await load())?.leave, both?.leave);
});

test('a broken form or incomplete image cannot wipe an existing draft', async () => {
  const { load, save } = editor('validation');
  await save(form);
  for (const components of [undefined, null, '', '{}', '{', ' '.repeat(40_001), '[{"type":12,"items":[{"media":{"url":""}}]}]']) {
    await assert.rejects(save({ ...form, components }), InvalidSettings);
  }
  await assert.rejects(save({ ...form, components: '[]', enabled: 'on' }), InvalidSettings);
  await assert.rejects(save({ ...form, components: '[{"type":17,"components":[]}]', enabled: 'on' }), InvalidSettings);
  assert.deepEqual((await load())?.join, { channelId: 'welcome', message: false, draft: { components: welcome } });
});

test('a stale editor cannot re-enable delivery, even on a second save', async () => {
  const { load, save, revision } = editor('older');
  await save({ ...form, enabled: 'on' });
  const older = { ...form, enabled: 'on', messageRevision: await revision('join') };
  await save(form);
  for (let i = 0; i < 2; i++) await assert.rejects(save(older), /changed/i);
  await assert.rejects(save({ ...form, messageRevision: undefined }), /changed/i);
  assert.deepEqual((await load())?.join, { channelId: 'welcome', message: false, draft: { components: welcome } });
});

test('only one competing edit can win, across both new and existing settings rows', async () => {
  const { load, save, revision } = editor('parallel');
  for (const text of ['first', 'next']) {
    const version = await revision('join');
    const current = { ...form, messageRevision: version, components: JSON.stringify([{ type: 10, content: text }]) };
    const results = await Promise.allSettled([save(current), save({ ...current, enabled: 'on' })]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.ok(results.some(r => r.status === 'rejected' && r.reason instanceof InvalidSettings));
    const result = results.find(r => r.status === 'fulfilled');
    assert.equal(result?.value, await revision('join'));
    assert.ok((await load())?.join);
  }
});

test('old rows with whitespace and escapes still work, independently of changes to the other event', async () => {
  const { load, save, revision } = editor('escaped');
  await client.execute({
    sql: 'INSERT INTO settings (Id, LeaveJoinMessage, ShortenAfterLines) VALUES (?, ?, 34)',
    args: ['escaped', '{ "join": { "message": { "components": [ { "type": 10, "content": "\\u0061" } ] } } }'],
  });
  const v = await revision('join');
  await save({ ...form, section: 'leave', enabled: 'on' });
  const other = (await load())?.leave;
  await save({ ...form, messageRevision: v });
  assert.deepEqual((await load())?.leave, other);
  assert.equal((await loadGuildSettings(db, 'escaped'))?.ShortenAfterLines, 34);
});
