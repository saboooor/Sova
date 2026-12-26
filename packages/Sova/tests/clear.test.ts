import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Collection, type ChatInputCommandInteraction, type FetchMessagesOptions } from 'discord.js';
import { createLogger } from 'winston';
import { clear } from '../src/commands/admin/clear';
import getMessages from '../src/util/messages/getMessages';

const originalLogger = global.logger;
before(() => { global.logger = createLogger({ silent: true }); });
after(() => { global.logger = originalLogger; });

const id = (n: number) => String(1234567890123456789n + BigInt(n));

function history(size: number, matches = (n: number) => n > 0) {
  const fetches: FetchMessagesOptions[] = [];
  const deleted: string[][] = [];
  const replies: string[] = [];
  const messages = Array.from({ length: size }, (_, i) => {
    const n = size - i;
    return { id: id(n), content: matches(n) ? 'match' : 'skip', bulkDeletable: n !== 1, author: { id: 'user' } };
  });
  const channel = {
    messages: {
      async fetch(options: FetchMessagesOptions) {
        fetches.push(options);
        const page = messages.filter(m => !options.before || m.id < options.before).slice(0, options.limit);
        return new Collection(page.map(m => [m.id, m]));
      },
    },
    async bulkDelete(batch: Collection<string, unknown>) {
      deleted.push([...batch.keys()]);
      return batch;
    },
  };
  const interaction = (scope: number, until?: string) => ({
    guild: { name: 'guild' },
    channel,
    options: {
      getInteger: () => scope,
      getUser: () => ({ id: 'user' }),
      getString: (name: string) => name === 'until' ? until ?? null : 'match',
    },
    editReply: async (reply: { content: string }) => replies.push(reply.content),
  }) as unknown as ChatInputCommandInteraction<'cached'>;
  const execute = (scope: number, until?: string) => {
    const command = interaction(scope, until);
    return clear.execute(command, command.client);
  };
  return { channel, interaction, execute, fetches, deleted, replies };
}

test('clear excludes the boundary and older messages even for a single page', async () => {
  const { execute, deleted } = history(8);
  await execute(5, id(6));
  assert.deepEqual(deleted, [[id(8), id(7)]]);
});

test('clear skips empty filtered pages and stops at the boundary without combining cursors', async () => {
  const { execute, deleted, fetches, replies } = history(300, n => n <= 200);
  await execute(250, id(198));
  assert.deepEqual(deleted, [[id(200), id(199)]]);
  assert.equal(fetches.length, 2);
  assert.equal(fetches[1]?.before, id(201));
  assert.ok(fetches.every(options => !options.after));
  assert.match(replies.at(-1)!, /Cleared 2 messages/);
});

test('clear caps the number examined and ends an empty search with an explanation', async () => {
  const { execute, fetches, deleted, replies } = history(105, n => n === 1);
  await execute(104);
  assert.deepEqual(fetches.map(options => options.limit), [100, 4]);
  assert.deepEqual(deleted, []);
  assert.match(replies.at(-1)!, /no messages/i);
});

test('clear refuses malformed boundaries before fetching or deleting anything', async () => {
  const { execute, fetches, replies } = history(10);
  await execute(5, 'oops');
  assert.equal(fetches.length, 0);
  assert.match(replies.at(-1)!, /message ID/);
});

test('a failed batch stops the clear and reports only completed deletions', async () => {
  const { execute, channel, replies } = history(250);
  const remove = channel.bulkDelete;
  channel.bulkDelete = async batch => {
    if (batch.has(id(150))) throw new Error('Missing permissions');
    return remove(batch);
  };
  await execute(250);
  assert.match(replies.at(-1)!, /stopped.*100 messages/i);
});

test('unbounded history for transcripts returns all pages in newest-first order', async () => {
  const { interaction } = history(200);
  const chunks = await getMessages(interaction(1).channel!, 'infinite');
  assert.deepEqual(chunks.flatMap(chunk => [...chunk.keys()]), Array.from({ length: 200 }, (_, i) => id(200 - i)));
});
