import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { ButtonInteraction, ChatInputCommandInteraction, Client } from 'discord.js';
import { createLogger } from 'winston';
import { ping } from '../src/commands/utilities/ping';
import pong from '../src/dict/pong.json';

const originalNow = Date.now;
const originalLogger = global.logger;
afterEach(() => {
  Date.now = originalNow;
  global.logger = originalLogger;
});

async function startPing() {
  let refresh!: (button: ButtonInteraction) => Promise<unknown>;
  let end!: () => Promise<unknown>;
  let now = 1000;
  Date.now = () => now;
  const ws = { ping: 42 };
  const messages: string[] = [];
  const record = async (payload: unknown) => { messages.push(JSON.stringify(payload)); };
  const interaction = {
    createdTimestamp: 990,
    async reply(payload: unknown) {
      await record(payload);
      return { createMessageComponentCollector: () => ({
        on(event: string, handler: typeof refresh & typeof end) {
          if (event === 'collect') refresh = handler;
          if (event === 'end') end = handler;
        },
      }) };
    },
    editReply: record,
  } as unknown as ChatInputCommandInteraction;
  await ping.execute(interaction, { ws } as Client<true>);
  now += 20000;
  ws.ping = 75;
  return {
    messages, end,
    click: (age: number, acknowledge = async () => {}) => refresh({
      createdTimestamp: now - age, deferUpdate: acknowledge, editReply: record,
    } as unknown as ButtonInteraction),
  };
}

test('each click samples its own timestamp and current gateway latency before acknowledgement', async () => {
  const { messages, click } = await startPing();
  assert.match(messages[0]!, /Message Latency\*\* 10ms/);
  await click(3);
  assert.match(messages[1]!, /Message Latency\*\* 3ms/);
  assert.match(messages[1]!, /API Latency\*\* 75ms/);
  for (let i = 1; i < pong.length; i++) await click(5);
  assert.ok(messages.at(-1)?.includes(`# ${pong[0]}`));
});

test('overlapping acknowledgements cannot reorder refreshes or restore an expired button', async () => {
  const { messages, click, end } = await startPing();
  const first = Promise.withResolvers<void>();
  const slow = click(7, () => first.promise);
  const fast = click(12);
  const finished = end();
  first.resolve();
  await Promise.all([slow, fast, finished]);
  assert.equal(messages.length, 4);
  assert.match(messages[1]!, /Message Latency\*\* 7ms/);
  assert.match(messages[2]!, /Message Latency\*\* 12ms/);
  assert.match(messages[3]!, /Message Latency\*\* 12ms/);
  assert.doesNotMatch(messages[3]!, /ping_again/);
});

test('an expired click does not prevent the next click or final cleanup', async () => {
  global.logger = createLogger({ silent: true });
  const { messages, click, end } = await startPing();
  await click(6, async () => { throw new Error('Expired'); });
  await click(4);
  await end();
  assert.equal(messages.length, 3);
  assert.ok(messages[1]?.includes(`# ${pong[1]}`));
  assert.doesNotMatch(messages[2]!, /ping_again/);
});
