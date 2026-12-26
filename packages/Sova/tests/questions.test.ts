import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, type ChatInputCommandInteraction, MessageFlags, type User } from 'discord.js';
import playQuestions from '../src/util/fun/questions';
import runSerially from '../src/util/guild/runSerially';

function player(id: string) {
  return {
    id, toString: () => `<@${id}>`,
    displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png',
  } as unknown as User;
}

const host = player('111111111111111111');
const guesser = player('222222222222222222');
const spectator = player('333333333333333333');

async function game(limit = 21, channel: { isSendable: () => boolean } | null = { isSendable: () => false }, ephemeral = false) {
  const client = new Client({ intents: [] });
  const publicUpdates: string[] = [];
  const privateReplies: { content: string; flags: number }[] = [];
  const prompts: string[] = [];
  const update = async (payload: unknown) => publicUpdates.push(JSON.stringify(payload));
  const message = {
    id: '444444444444444444', channelId: 'channel', guildId: 'guild',
    channel, flags: { has: () => ephemeral }, edit: update,
  };
  const replyEdits: string[] = [];
  const interaction = {
    client, user: host,
    editReply: async (payload: unknown) => replyEdits.push(JSON.stringify(payload)),
    reply: async (payload: unknown) => {
      await update(payload);
      return { resource: { message } };
    },
  } as unknown as ChatInputCommandInteraction;
  const collector = await playQuestions(interaction, guesser, limit);
  let sequence = 0;
  const drain = () => runSerially(`questions:${message.id}`, async () => {});
  const send = async (user: User, action: string, value?: string, messageId = message.id) => {
    await collector.handleCollect({
      user, id: String(++sequence), message: { id: messageId }, channelId: 'channel', guildId: 'guild',
      customId: `questions|${action}`,
      isButton: () => value === undefined,
      isModalSubmit: () => value !== undefined,
      isFromMessage: () => true,
      fields: { getTextInputValue: () => value },
      reply: privateReplies.push.bind(privateReplies),
      followUp: privateReplies.push.bind(privateReplies),
      showModal: async (modal: unknown) => prompts.push(JSON.stringify(modal)),
      update,
    });
    await drain();
  };
  return { publicUpdates, privateReplies, prompts, send, collector, drain, replyEdits };
}

test('the secret stays with the host until the host confirms a correct guess', async () => {
  const { publicUpdates, privateReplies, prompts, send, collector } = await game();
  await send(host, '0|choose', 'night owl');
  await send(guesser, '0|ask');
  assert.match(prompts[0]!, /"custom_id":"question"/);
  assert.doesNotMatch(prompts[0]!, /night owl/);
  await send(guesser, '0|ask', 'Is it a bird?');
  await send(spectator, '0|finish');
  await send(guesser, '0|yes');
  assert.equal(publicUpdates.length, 3);
  assert.doesNotMatch(publicUpdates.join(''), /night owl/);
  assert.match(privateReplies[0]!.content, /night owl/);
  assert.ok(privateReplies.every(reply => reply.flags === MessageFlags.Ephemeral));
  await send(host, '0|finish');
  assert.match(publicUpdates.at(-1)!, /night owl/);
  assert.doesNotMatch(publicUpdates.at(-1)!, /custom_id/);
  assert.ok(collector.ended);
});

test('other messages, stale forms and simultaneous clicks cannot take another turn', async () => {
  const { publicUpdates, send, collector } = await game(2);
  await send(host, '0|choose', 'wrong game', 'another-message');
  await send(spectator, '0|choose', 'not the host');
  await send(host, '0|choose', 'private answer');
  await send(host, '0|ask', 'not the guesser');
  await send(guesser, '0|ask', 'First?');
  await Promise.all([send(host, '0|yes'), send(host, '0|no')]);
  await send(guesser, '0|ask', 'stale');
  assert.equal(publicUpdates.length, 4);
  assert.match(publicUpdates.at(-1)!, /First\?.+Yes/);
  await send(guesser, '1|ask', 'Second?');
  await send(host, '1|sometimes');
  assert.ok(collector.ended);
  assert.match(publicUpdates.at(-1)!, /ran out of questions/);
  assert.doesNotMatch(publicUpdates.join(''), /stale|private answer|wrong game|not the host|not the guesser/);
});

test('a slow notification cannot delay the next player opening a question', async () => {
  const pending = Promise.withResolvers<void>();
  const channel = { isSendable: () => true, send: async () => ({ delete: () => pending.promise }) };
  const { prompts, send, collector } = await game(21, channel);
  const first = send(host, '0|choose', 'secret');
  const next = send(guesser, '0|ask');
  await new Promise(resolve => setImmediate(resolve));
  const opened = prompts.length;
  pending.resolve();
  await Promise.all([first, next]);
  collector.stop();
  assert.equal(opened, 1);
});

test('timeout removes the controls without revealing the answer', async () => {
  const { publicUpdates, send, collector, drain } = await game();
  await send(host, '0|choose', 'secret');
  collector.stop('time');
  await drain();
  assert.match(publicUpdates.at(-1)!, /Time ran out/);
  assert.doesNotMatch(publicUpdates.at(-1)!, /secret|custom_id/);
});

test('uncached and ephemeral games expire through the original interaction before its token expires', async () => {
  for (const ephemeral of [false, true]) {
    const { replyEdits, send, collector, drain } = await game(21, ephemeral ? undefined : null, ephemeral);
    let extended = false;
    collector.resetTimer = () => { extended = true; };
    await send(host, '0|choose', 'secret');
    collector.stop('time');
    await drain();
    assert.match(replyEdits[0] ?? '', /Time ran out/);
    assert.doesNotMatch(replyEdits[0]!, /secret|custom_id/);
    assert.ok(collector.options.time! > 0 && collector.options.time! < 15 * 60_000);
    assert.equal(extended, false);
  }
});

test('a maximum-length game stays under the component text limit', async () => {
  const { publicUpdates, send, collector } = await game(25);
  await send(host, '0|choose', 'a'.repeat(100));
  for (let round = 0; round < 25; round++) {
    await send(guesser, `${round}|ask`, 'q'.repeat(100));
    await send(host, `${round}|${round === 24 ? 'finish' : 'sometimes'}`);
  }
  assert.equal(publicUpdates.length, 52);
  assert.ok(collector.ended);
  for (const update of publicUpdates) {
    let length = 0;
    JSON.parse(update, (key, value) => {
      if (key === 'content') length += value.length;
      return value;
    });
    assert.ok(length <= 4000);
  }
});
