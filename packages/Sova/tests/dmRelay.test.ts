import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ChannelType, type Client, Collection, ComponentType, type Message } from 'discord.js';
import { createLogger } from 'winston';
import relay from '../src/events/messageCreate/dm';

const originalLogger = global.logger;
before(() => { global.logger = createLogger({ silent: true }); });
after(() => { global.logger = originalLogger; });

const recipient = {
  id: '123456789012345678',
  username: 'user',
  displayName: 'User',
  createdTimestamp: 1234567890000,
  avatarURL: () => null,
  displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png',
};
const bot = { id: '123456789012345679', bot: true };
const forumId = '1509039866317504666';

function message(id: number, channel: unknown, author: unknown = recipient) {
  return { id: String(id), author, content: `message ${id}`, channel, attachments: new Collection(), components: [], embeds: [] } as unknown as Message;
}

test('simultaneous DMs create one thread, backfill only earlier user messages, and relay each live message once', async () => {
  const sent: string[] = [];
  const webhook = { owner: bot, send: async ({ content }: { content: string }) => sent.push(content) };
  const threads = new Collection();
  const forum = {
    id: forumId,
    type: ChannelType.GuildForum,
    fetchWebhooks: async () => new Collection([['webhook', webhook]]),
    threads: {
      cache: threads,
      async create() {
        const id = String(threads.size + 1);
        const thread = { id, client: { user: bot }, parent: forum, isThread: () => true };
        threads.set(id, thread);
        return thread;
      },
    },
  };
  const guild = { channels: { cache: new Map([[forumId, forum]]) } };
  const client = { guilds: { cache: new Map([['811354612547190794', guild]]) } } as unknown as Client<true>;
  const history = new Collection<string, Message>();
  const channel = { type: ChannelType.DM, isThread: () => false, messages: { fetch: async () => history } };
  const first = message(4, channel);
  const second = message(5, channel);
  for (const item of [second, first, message(3, channel), message(2, channel, bot), message(1, channel)]) {
    history.set(item.id, item);
  }

  await Promise.all([relay(client, first), relay(client, second)]);
  assert.equal(threads.size, 1);
  assert.deepEqual(sent, ['message 1', 'message 3', 'message 4', 'message 5']);
});

test('bot messages, unrelated guilds and a missing support guild are harmless', async () => {
  const client = { guilds: { cache: new Map() } } as unknown as Client<true>;
  await relay(client, message(1, undefined, bot));
  await relay(client, message(2, { isThread: () => false, type: ChannelType.GuildText }));
  await relay(client, message(3, { isThread: () => false, type: ChannelType.DM }));
});

test('staff replies only reach the user identified by a bot-authored starter and await delivery', async () => {
  const delivered: string[] = [];
  const client = {
    user: bot,
    users: {
      fetch: async (id: string) => ({
        send: async () => { delivered.push(id); throw new Error('DMs disabled'); },
      }),
    },
  } as unknown as Client<true>;
  let author = recipient.id;
  const thread = {
    isThread: () => true,
    parentId: forumId,
    client,
    fetchStarterMessage: async () => ({
      author: { id: author },
      components: [{ type: ComponentType.Container, components: [{}, {}, { type: ComponentType.TextDisplay, content: recipient.id }] }],
    }),
  };
  await relay(client, message(1, thread));
  assert.deepEqual(delivered, []);
  author = bot.id;
  await assert.rejects(relay(client, message(2, thread)), /DMs disabled/);
  assert.deepEqual(delivered, [recipient.id]);
});

test('a slow staff reply cannot be overtaken by the next message in its thread', async () => {
  const delivered: string[] = [];
  const client = {
    user: bot,
    users: {
      fetch: async () => ({
        async send({ content }: { content: string }) {
          if (content === 'message 1') await new Promise(resolve => setImmediate(resolve));
          delivered.push(content);
        },
      }),
    },
  } as unknown as Client<true>;
  const thread = {
    id: 'thread', isThread: () => true, parentId: forumId, client,
    fetchStarterMessage: async () => ({
      author: bot,
      components: [{ type: ComponentType.Container, components: [{}, {}, { type: ComponentType.TextDisplay, content: recipient.id }] }],
    }),
  };
  await Promise.all([relay(client, message(1, thread)), relay(client, message(2, thread))]);
  assert.deepEqual(delivered, ['message 1', 'message 2']);
});
