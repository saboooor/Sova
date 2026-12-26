import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatInputCommandInteraction, Client } from 'discord.js';
import { react } from '../src/commands/admin/react';

const id = '123456789012345678';
async function run({ messageId = id, fail = false, missing = false, dm = false } = {}) {
  const edits: string[] = [];
  const reactions: string[][] = [];
  const interaction = {
    channel: missing ? null : {
      id: 'channel',
      messages: {
        async react(...args: string[]) {
          if (fail) throw new Error('internal details');
          reactions.push(args);
        },
      },
    },
    guildId: dm ? null : 'guild',
    options: { getString: (key: string) => key === 'id' ? messageId : '⭐' },
    async editReply(value: string | { content: string }) {
      edits.push(typeof value === 'string' ? value : value.content);
    },
  } as unknown as ChatInputCommandInteraction;
  await react.execute(interaction, {} as Client<true>);
  assert.equal(edits.length, 1);
  return { reactions, reply: edits[0]! };
}

test('a rejected reaction gives one failure reply without internal details', async () => {
  const { reply } = await run({ fail: true });
  assert.match(reply, /could not add/i);
  assert.doesNotMatch(reply, /Added reaction|internal details/);
});

test('invalid IDs and missing channels cannot produce a success', async () => {
  for (const options of [{ messageId: 'not an ID' }, { missing: true }]) {
    const { reactions, reply } = await run(options);
    assert.deepEqual(reactions, []);
    assert.doesNotMatch(reply, /Added reaction/);
  }
});

test('successful replies link to the original message in guilds and DMs', async () => {
  for (const dm of [true, false]) {
    const { reactions, reply } = await run({ dm });
    assert.deepEqual(reactions, [[id, '⭐']]);
    assert.ok(reply.includes(`https://discord.com/channels/${dm ? '@me' : 'guild'}/channel/${id}`));
  }
});
