import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Collection, type Guild, type Message } from 'discord.js';
import getTranscript from '../src/util/messages/getTranscript';
import parseMentions from '../src/util/messages/parseMentions';

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const id = '111111111111111111';

function fixture() {
  const calls = { members: 0, users: 0, channels: 0, roles: 0 };
  const channels = { fetch: async () => { calls.channels++; return { name: 'help' }; } };
  const guild = {
    id: 'guild', name: 'Server', iconURL: () => null, channels,
    members: { fetch: async () => { calls.members++; throw new Error('member left'); } },
    roles: { fetch: async () => { calls.roles++; return { name: 'Team $&' }; } },
    client: { channels, users: { fetch: async () => { calls.users++; return { username: 'Alex' }; } } },
  } as unknown as Guild;
  const messages = new Collection<string, Message<true>>();
  const content = `<@${id}> <@!${id}> <#${id}> <@&${id}>`;
  for (let i = 100; i > 0; i--) {
    const msg = {
      id: String(i), createdAt: new Date(i), guild, channel: { id: 'ticket', name: 'support', guild },
      author: { id: 'author', username: 'Former member', avatarURL: () => null },
      member: null, content,
      embeds: [{ description: content, fields: [{ name: 'Field', value: content }] }],
      attachments: new Collection(), reactions: { cache: new Collection() },
    } as unknown as Message<true>;
    messages.set(msg.id, msg);
  }
  return { guild, messages, calls };
}

test('lookups are shared across authors, content and embed fields for one transcript only', async () => {
  const { messages, calls } = fixture();
  const logs: { id: string; content: string; embeds: { fields: { value: string }[] }[] }[] = [];
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    logs.push(...JSON.parse(String(init.body)).logs);
    return new Response('https://transcript.luminescent.dev/test');
  }) as typeof fetch;
  await getTranscript(messages);
  assert.deepEqual(calls, { members: 1, users: 1, channels: 1, roles: 1 });
  assert.equal(logs.length, 100);
  assert.equal(logs[0]?.id, '1');
  assert.equal(logs[99]?.id, '100');
  const expected = '**@Alex** **@Alex** **#help** **@Team $&**';
  assert.equal(logs[0]?.content, expected);
  assert.equal(logs[99]?.embeds[0]?.fields[0]?.value, expected);
  await getTranscript(messages);
  assert.deepEqual(calls, { members: 2, users: 2, channels: 2, roles: 2 });
});

test('repeated URLs are each linked once and short times omit the date', async () => {
  const { guild } = fixture();
  const url = 'https://example.com/docs';
  const link = `[${url}](${url})`;
  const time = new Date(1000).toLocaleString('default', { hour: 'numeric', minute: 'numeric', hour12: true });
  assert.equal(await parseMentions(`${url} ${url} <t:1:t>`, guild), `${link} ${link} **${time}**`);
  const formatted = `[Guide](${url}) <${url}> ${link}`;
  assert.equal(await parseMentions(`${formatted} ${url}`, guild), `${formatted} ${link}`);
});

test('a failed role lookup is shared and retains the unknown role placeholder', async () => {
  const { guild } = fixture();
  let calls = 0;
  Object.assign(guild.roles, { fetch: async () => { calls++; throw new Error('removed'); } });
  const role = `<@&${id}>`;
  assert.equal(await parseMentions(`${role} ${role}`, guild), '**@Unknown Role** **@Unknown Role**');
  assert.equal(calls, 1);
});
