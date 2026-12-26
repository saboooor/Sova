import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { type AutocompleteInteraction, type ChatInputCommandInteraction, type Client, Collection, SlashCommandBuilder } from 'discord.js';

let suggest: typeof import('../src/commands/utilities/suggest').suggest;
let restore: () => void;
before(async () => {
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db } = await import('../src/util/db/drizzle');
    const original = db.$client.execute;
    restore = () => { db.$client.execute = original; };
    Object.assign(db.$client, { execute: async () => ({ rows: [] }) });
    ({ suggest } = await import('../src/commands/utilities/suggest'));
  }
  finally {
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
});
after(() => restore?.());

const id = '123456789012345678';
const client = { user: { id: 'bot' } } as Client<true>;

function fixture({ visible = true, botVisible = true, thread = false, command = 'results', messageId = id as string | null } = {}) {
  const replies: string[] = [];
  const choices: { name: string; value: string }[][] = [];
  const requests: unknown[] = [];
  const reactions = new Map([
    ['👍', { count: 4, me: true }], ['👎', { count: 1, me: false }],
    ['🔔', { count: 50, me: true }], ['⭐', { count: 10, me: true }],
  ]);
  const message = {
    author: { id: 'bot' }, id, url: 'https://discord.com/channels/1/2/' + id,
    embeds: [{ title: 'Suggestion', description: 'Plant trees' }], reactions: { cache: reactions },
  };
  const channel = {
    id: 'channel', isThread: () => false, isTextBased: () => true, isSendable: () => true,
    messages: {
      async fetch(input: { limit?: number }) {
        requests.push(input);
        return input.limit ? new Collection([[id, message]]) : message;
      },
    },
  };
  const guild = {
    id: 'results-guild', members: { me: { permissionsIn: () => ({ has: () => botVisible }) } },
    channels: { cache: new Map() },
  };
  const interaction = {
    guild, member: {
      guild, permissions: { has: () => false },
      permissionsIn: () => ({ has: (permissions: string[]) => visible && permissions.includes('ReadMessageHistory') && permissions.includes('ViewChannel') }),
    },
    memberPermissions: { has: () => false },
    channel: thread ? { id, parentId: channel.id, parent: channel, isThread: () => true } : channel,
    channelId: thread ? id : channel.id,
    options: { getSubcommand: () => command, getString: () => messageId, getFocused: () => 'plant' },
    editReply: async (result: string) => replies.push(result),
    respond: async (items: typeof choices[number]) => choices.push(items),
  };
  return {
    replies, requests, choices, reactions, message,
    run: () => suggest.execute(interaction as unknown as ChatInputCommandInteraction<'cached'>, client),
    complete: () => suggest.autoComplete!(client, interaction as unknown as AutocompleteInteraction<'cached'>),
  };
}

test('registers private results with an optional suggestion ID and autocomplete', () => {
  const data = suggest.cmd!(new SlashCommandBuilder().setName('suggest').setDescription(suggest.description)).toJSON();
  assert.deepEqual(suggest.flags, ['Ephemeral']);
  const sub = data.options?.find(option => option.name === 'results');
  assert.ok(sub && 'options' in sub);
  assert.match(JSON.stringify(sub.options), /"autocomplete":true/);
  assert.doesNotMatch(JSON.stringify(sub.options), /"required":true/);
});

test('live results exclude the bot seed, notifications and unrelated reactions', async () => {
  const poll = fixture();
  await poll.run();
  assert.match(poll.replies[0]!, /👍 \*\*3\*\* \(75%\)/);
  assert.match(poll.replies[0]!, /👎 \*\*1\*\* \(25%\)/);
  assert.doesNotMatch(poll.replies[0]!, /🔔|⭐/);
  assert.ok(poll.replies[0]!.includes(poll.message.url));
  assert.deepEqual(poll.requests, [{ message: id, force: true }]);
});

test('a discussion thread can supply the ID and report an empty poll', async () => {
  const poll = fixture({ thread: true, messageId: null });
  poll.reactions.clear();
  await poll.run();
  assert.match(poll.replies[0]!, /No votes/);
  assert.deepEqual(poll.requests, [{ message: id, force: true }]);
  await poll.complete();
  assert.deepEqual(poll.choices, [[{ name: 'This suggestion', value: id }]]);
});

test('results and autocomplete both respect channel access and moderator boundaries', async () => {
  for (const options of [{ visible: false }, { botVisible: false }, { command: 'approve' }, { command: 'deny' }]) {
    const poll = fixture(options);
    await poll.run();
    await poll.complete();
    assert.deepEqual(poll.requests, []);
    assert.deepEqual(poll.choices, [[]]);
    assert.doesNotMatch(poll.replies[0]!, /Plant trees|👍/);
  }
});

test('missing IDs, foreign messages and closed suggestions cannot masquerade as live results', async () => {
  const empty = fixture({ messageId: null });
  await empty.run();
  assert.equal(empty.requests.length, 0);
  for (const closed of [false, true]) {
    const poll = fixture();
    if (closed) poll.message.embeds[0]!.title = 'Suggestion (Approved)';
    else poll.message.author.id = 'other';
    await poll.run();
    assert.match(poll.replies[0]!, /could not be found/);
  }
});
