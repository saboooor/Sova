import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { type CommandInteraction, Message, MessageFlags } from 'discord.js';
import { createLogger } from 'winston';
import { errorFunc } from '../src/util/misc/error';

const originalLogger = global.logger;
before(() => { global.logger = createLogger({ silent: true }); });
after(() => { global.logger = originalLogger; });

function target(state: { deferred?: boolean; replied?: boolean; ephemeral?: boolean | null } = {}, fail = false) {
  const sends: { method: string; payload: any }[] = [];
  const send = (method: string) => async (payload: unknown) => {
    sends.push({ method, payload });
    if (fail) throw new Error('Send failed');
  };
  const support = { isSendable: () => true, send: send('support') };
  const guild = { channels: { cache: new Map([['830013224753561630', support]]) } };
  const interaction = {
    ...state,
    id: '123456789012345678',
    client: { guilds: { cache: new Map([['811354612547190794', guild]]) } },
    reply: send('reply'),
    editReply: send('edit'),
    followUp: send('followUp'),
  } as unknown as CommandInteraction;
  return { interaction, sends };
}

test('unexpected failures send a private reference first and never upload logs or exception text', async () => {
  const { interaction, sends } = target();
  await errorFunc(new Error('private exception'), interaction);
  assert.deepEqual(sends.map(s => s.method), ['reply', 'support']);
  assert.ok(sends[0]?.payload.flags.includes(MessageFlags.Ephemeral));
  for (const { payload } of sends) {
    const body = JSON.stringify(payload);
    assert.ok(body.includes(interaction.id));
    assert.doesNotMatch(body, /private exception/);
    assert.equal(payload.files, undefined);
    assert.deepEqual(payload.allowedMentions.parse, []);
  }
});

test('validation feedback finishes the deferred reply and skips support', async () => {
  const { interaction, sends } = target({ deferred: true, ephemeral: true });
  await errorFunc('Choose a channel.', interaction, true);
  assert.deepEqual(sends.map(s => s.method), ['edit']);
  assert.match(JSON.stringify(sends), /Choose a channel/);
});

test('deferred component updates and completed replies receive private follow-ups', async () => {
  for (const state of [{ deferred: true, ephemeral: null }, { replied: true }]) {
    const { interaction, sends } = target(state);
    await errorFunc('Try again.', interaction, true);
    assert.deepEqual(sends.map(s => s.method), ['followUp']);
    assert.ok(sends[0]?.payload.flags.includes(MessageFlags.Ephemeral));
  }
});

test('reply and support delivery failures are both handled', async () => {
  const { interaction, sends } = target({}, true);
  await errorFunc(null, interaction);
  assert.deepEqual(sends.map(s => s.method), ['reply', 'support']);
});

test('a message whose channel disappeared still reports the original failure to support', async () => {
  const { interaction, sends } = target();
  // Exercise discord.js Message.reply with a missing channel.
  const message = Object.create(Message.prototype, {
    id: { value: interaction.id }, client: { value: interaction.client }, channel: { value: null },
  }) as Message;
  await errorFunc(new Error('command failed'), message);
  assert.deepEqual(sends.map(s => s.method), ['support']);
});
