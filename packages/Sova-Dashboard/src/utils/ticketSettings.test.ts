import assert from 'node:assert/strict';
import { after, before, test, type TestContext } from 'node:test';
import { createClient } from '@libsql/client';
import type { RequestEventBase } from '@qwik.dev/router';
import { schema, settings } from '@sova/drizzle-schema';
import { ChannelType, ComponentType, MessageFlags, type RESTPostAPIChannelMessageJSONBody } from 'discord-api-types/v10';
import { getTableColumns } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { saveGuildSetup } from './guildSetup';
import { type Guild, InvalidSettings, loadGuildSettings, saveGuildSettings } from './guildSettings';

const client = createClient({ url: 'file::memory:' });
const db = drizzle(client, { schema });
before(async () => {
  const columns = Object.values(getTableColumns(settings)).map(column => column.name);
  await client.execute(`CREATE TABLE settings (${columns.join(', ')}, PRIMARY KEY (Id))`);
});
after(() => client.close());

function editor(id: string) {
  const guild = {
    guild: { id }, channels: [{ id: 'logs', type: ChannelType.GuildText }], roles: [],
  } as unknown as Guild;
  const load = async () => (await loadGuildSettings(db, id))?.Tickets;
  const form = async () => ({
    section: 'tickets', mode: 'buttons', numbered: 'on', enabled: 'on',
    ticketRevision: JSON.stringify(await load() ?? null),
  });
  const save = (data: Record<string, unknown>) => saveGuildSettings(db, guild, data);
  return { load, form, save };
}

test('ticket uploads and staff log delivery are independent and can be changed in both directions', async () => {
  const { load, form, save } = editor('separate');
  await save({ ...await form(), transcripts: 'logs' });
  assert.equal((await load())?.transcriptUploads, false);
  assert.equal((await load())?.logChannelId, 'logs');
  await save({ ...await form(), transcriptUploads: 'on' });
  assert.equal((await load())?.transcriptUploads, true);
  assert.equal((await load())?.logChannelId, undefined);
});

test('an older dashboard tab cannot turn uploads back on or revert the staff channel', async () => {
  const { load, form, save } = editor('stale');
  await save({ ...await form(), transcriptUploads: 'on' });
  const first = await form();
  const second = await form();
  await save({ ...first, transcripts: 'logs' });
  await assert.rejects(save({ ...second, mode: 'reactions', transcriptUploads: 'on' }), /refresh/i);
  assert.equal((await load())?.transcriptUploads, false);
  assert.equal((await load())?.logChannelId, 'logs');
  assert.equal((await load())?.mode, 'buttons');
});

test('exactly one simultaneous save wins for both new and existing ticket settings', async () => {
  const { form, save } = editor('simultaneous');
  for (const mode of ['reactions', 'buttons']) {
    const current = { ...await form(), mode };
    const results = await Promise.allSettled([save(current), save({ ...current, transcriptUploads: 'on' })]);
    assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
    assert.ok(results.some(item => item.status === 'rejected' && item.reason instanceof InvalidSettings));
  }
});

test('existing JSON with extra fields and unrelated settings survives a save', async () => {
  const { form, load, save } = editor('legacy');
  await client.execute({
    sql: 'INSERT INTO settings (Id, Tickets, ShortenAfterLines) VALUES (?, ?, 50)',
    args: ['legacy', '{ "enabled": true, "future": {"other": 23}, "logChannelId": "logs" }'],
  });
  await save({ ...await form(), mode: 'reactions', autoClose: 'on' });
  const current = await load();
  assert.equal(current?.transcriptUploads, false);
  assert.equal(current?.autoClose, true);
  assert.equal(current?.logChannelId, undefined);
  assert.equal(current?.mode, 'reactions');
  assert.deepEqual(Reflect.get(current!, 'future'), { other: 23 });
  assert.equal((await loadGuildSettings(db, 'legacy'))?.ShortenAfterLines, 50);
});

test('unversioned forms and invalid switches cannot change ticket settings', async () => {
  const { load, form, save } = editor('invalid');
  await assert.rejects(save({ section: 'tickets', mode: 'buttons' }), InvalidSettings);
  await assert.rejects(save({ ...await form(), transcriptUploads: 'true' }), InvalidSettings);
  await assert.rejects(save({ ...await form(), transcriptUploads: ['on', 'off'] }), InvalidSettings);
  assert.equal(await load(), undefined);
});

const channel = '123456789012345678';
const panel = '234567890123456789';
const request = { env: { get: () => 'fixture' } } as unknown as RequestEventBase;

async function publish(t: TestContext, id: string, mode: 'buttons' | 'reactions', options: {
  enabled?: boolean;
  put?: number;
  patch?: number;
  badResponse?: boolean;
} = {}) {
  const guild = {
    guild: { id }, channels: [{ id: channel, type: ChannelType.GuildText }], roles: [],
  } as unknown as Guild;
  await db.insert(settings).values({ Id: id, Tickets: { mode, enabled: options.enabled ?? true } });
  const calls: { method: string; path: string; body: RESTPostAPIChannelMessageJSONBody }[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    calls.push({ method, path: new URL(input).pathname, body: JSON.parse(String(init.body ?? '{}')) });
    const status = method === 'PUT' ? options.put ?? 204 : method === 'PATCH' ? options.patch ?? 200 : 200;
    if (status === 204) return new Response(null, { status });
    if (status >= 400) return Response.json({ code: status === 404 ? 10008 : 50013 }, { status });
    return Response.json(options.badResponse ? {} : { id: panel, channel_id: channel });
  });
  return {
    calls, run: () => saveGuildSetup(request, db, guild, { section: 'ticket-panel', channel }),
    url: `https://discord.com/channels/${id}/${channel}/${panel}`,
  };
}

test('a missing reaction permission adds a working button to the existing dashboard panel', async t => {
  const { run, calls, url } = await publish(t, 'fallback', 'reactions', { put: 403 });
  const result = await run();
  assert.equal(result.url, url);
  assert.match(result.message, /button/i);
  assert.deepEqual(calls.map(call => call.method), ['POST', 'PUT', 'PATCH']);
  assert.match(calls[0]!.body.embeds![0]!.description!, /\/ticket/);
  const edit = calls[2]!;
  assert.equal(edit.path, `/api/v10/channels/${channel}/messages/${panel}`);
  assert.doesNotMatch(edit.body.embeds![0]!.description!, /react/i);
  assert.deepEqual(edit.body.allowed_mentions, { parse: [] });
  assert.equal(edit.body.flags, undefined);
  const row = edit.body.components![0];
  assert.ok(row?.type === ComponentType.ActionRow);
  assert.equal(Reflect.get(row.components[0]!, 'custom_id'), 'create_ticket');
});

test('failure of both controls preserves the slash instructions and returns a direct link', async t => {
  const { run, calls, url } = await publish(t, 'instructions', 'reactions', { put: 403, patch: 503 });
  const result = await run();
  assert.equal(result.url, url);
  assert.match(result.message, /\/ticket/);
  assert.match(result.message, /check/i);
  assert.deepEqual(calls.map(call => call.method), ['POST', 'PUT', 'PATCH']);
});

test('a deleted panel is reported as missing without a repost', async t => {
  const { run, calls } = await publish(t, 'gone', 'reactions', { put: 404 });
  await assert.rejects(run(), { status: 404 });
  assert.deepEqual(calls.map(call => call.method), ['POST', 'PUT']);
});

test('an exhausted reaction rate limit leaves the slash instructions without another request', async t => {
  const { run, calls, url } = await publish(t, 'limited', 'reactions', { put: 429 });
  const result = await run();
  assert.equal(result.url, url);
  assert.match(result.message, /\/ticket/);
  assert.deepEqual(calls.map(call => call.method), ['POST', 'PUT']);
});

test('a panel deleted during the button edit is reported as missing', async t => {
  const { run, calls } = await publish(t, 'gone-edit', 'reactions', { put: 403, patch: 404 });
  await assert.rejects(run(), { status: 404 });
  assert.deepEqual(calls.map(call => call.method), ['POST', 'PUT', 'PATCH']);
});

test('an unconfirmed post never produces a broken link or edits another message', async t => {
  const { run, calls } = await publish(t, 'unconfirmed', 'reactions', { badResponse: true });
  await assert.rejects(run(), /check/i);
  assert.deepEqual(calls.map(call => call.method), ['POST']);
});

test('disabled tickets never post a panel', async t => {
  const { run, calls } = await publish(t, 'disabled', 'reactions', { enabled: false });
  await assert.rejects(run(), InvalidSettings);
  assert.deepEqual(calls, []);
});

for (const mode of ['buttons', 'reactions'] as const) {
  test(`successful ${mode} panels post once without an extra edit`, async t => {
    const { run, calls, url } = await publish(t, 'ok-' + mode, mode);
    assert.equal((await run()).url, url);
    assert.deepEqual(calls.map(call => call.method), mode === 'buttons' ? ['POST'] : ['POST', 'PUT']);
    if (mode === 'buttons') assert.equal(calls[0]!.body.flags, MessageFlags.IsComponentsV2);
  });
}
