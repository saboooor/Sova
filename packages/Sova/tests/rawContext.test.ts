import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { AttachmentBuilder, type InteractionEditReplyOptions, type MessageContextMenuCommandInteraction } from 'discord.js';
import { createLogger } from 'winston';
import rawReply from '../src/util/messages/rawReply';

const originalLogger = global.logger;
const originalError = global.error;
before(() => { global.logger = createLogger({ silent: true }); });
after(() => {
  global.logger = originalLogger;
  global.error = originalError;
});

async function invoke(commandName: string, targetMessage: unknown, fail = false) {
  const { default: dispatch } = await import('../src/events/interactionCreate/Context');
  const replies: (InteractionEditReplyOptions | string)[] = [];
  const interaction = {
    commandName,
    targetMessage,
    user: { username: 'test' },
    isContextMenuCommand: () => true,
    isMessageContextMenuCommand: () => true,
    inCachedGuild: () => false,
    deferReply: async (options: unknown) => assert.deepEqual(options, { flags: ['Ephemeral'] }),
    editReply: async (reply: InteractionEditReplyOptions | string) => {
      if (fail) throw new Error('Reply failed');
      replies.push(reply);
    },
  } as unknown as MessageContextMenuCommandInteraction;
  await dispatch(interaction.client, interaction);
  return replies;
}

test('raw message replies work with a resolved DM target and disable mentions', async () => {
  const replies = await invoke('Get Raw Message', { content: '@everyone' });
  assert.deepEqual(replies, [{ content: '```md\n@everyone\n```', allowedMentions: { parse: [] } }]);
  assert.deepEqual(await invoke('Get Raw Message', { content: '' }), ['There is no text in this message!']);
  assert.deepEqual(await invoke('Get Raw Embed JSON', { embeds: [] }), ['There is no embed in this message!']);
});

test('the full 2000-character reply is allowed and oversized or fenced content is preserved in a file', () => {
  assert.equal(rawReply('a'.repeat(1990), 'md').content?.length, 2000);
  for (const content of ['a'.repeat(1991), 'hello\n```\nこんにちは']) {
    const file = rawReply(content, 'md').files?.[0];
    assert.ok(file instanceof AttachmentBuilder);
    assert.equal(file.name, 'message.txt');
    assert.equal(file.attachment.toString(), content);
  }
});

test('all embed data survives a JSON file response without reposting embeds', async () => {
  const embeds = [{ description: 'x'.repeat(2100) }, { title: 'second' }];
  const [reply] = await invoke('Get Raw Embed JSON', { embeds });
  assert.ok(reply && typeof reply !== 'string');
  assert.equal(reply.embeds, undefined);
  const file = reply.files?.[0];
  assert.ok(file instanceof AttachmentBuilder);
  assert.equal(file.name, 'embed.json');
  assert.deepEqual(JSON.parse(file.attachment.toString()), embeds);
});

test('rejected edits are awaited by context command dispatch', async () => {
  const errors: unknown[] = [];
  global.error = async err => { errors.push(err); return undefined; };
  await invoke('Get Raw Message', { content: 'text' }, true);
  assert.equal(errors.length, 1);
  assert.match(String(errors[0]), /Reply failed/);
});
