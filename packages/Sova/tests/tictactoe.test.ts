import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, test } from 'node:test';
import { ButtonStyle, type CommandInteraction, type User } from 'discord.js';
import { Circle, X } from '../src/dict/emoji';
import createTicTacToe from '../src/util/fun/tictactoe';
import runSerially from '../src/util/guild/runSerially';

const random = Math.random;
afterEach(() => { Math.random = random; });

async function game(bot = false, roll = 0.99, context: 'guild' | 'uncached' | 'ephemeral' | 'dm' = 'guild') {
  Math.random = () => roll;
  const player = (id: string, bot = false) => ({
    id, bot, toString: () => `<@${id}>`, displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png',
  }) as unknown as User;
  const updates: string[] = [];
  const rejections: string[] = [];
  const update = async (payload: unknown) => {
    // Clicks in the same tick see the same board until the update completes.
    await Promise.resolve();
    updates.push(JSON.stringify(payload));
  };
  const events = new EventEmitter();
  const collector = Object.assign(events, {
    ended: false,
    stop(reason: string) { this.ended = true; events.emit('end', [], reason); },
  });
  let timeout = 0;
  let channelEdits = 0;
  const message = {
    id: 'board',
    channel: context === 'uncached' ? null : {},
    flags: { has: () => context === 'ephemeral' },
    createMessageComponentCollector: ({ time }: { time: number }) => {
      timeout = time;
      return collector;
    },
    async edit(payload: unknown) {
      channelEdits++;
      await update(payload);
    },
  };
  const interaction = {
    id: 'game', inCachedGuild: () => context === 'guild' || context === 'ephemeral',
    async editReply(payload: unknown) {
      await update(payload);
      return message;
    },
  } as unknown as CommandInteraction;
  await createTicTacToe(player('x'), player('o', bot), interaction);
  const cells = () => JSON.parse(updates.at(-1)!).components[0].components
    .slice(2, 5).flatMap((row: { components: unknown[] }) => row.components) as {
      custom_id: string; emoji: { id: string }; disabled: boolean; style: ButtonStyle;
    }[];
  const move = async (id: string, index: number, channel?: unknown) => {
    events.emit('collect', {
      user: { id }, customId: cells()[index]!.custom_id, update, channel,
      reply: async ({ content }: { content: string }) => rejections.push(content),
    });
    await runSerially('tictactoe:board', async () => {});
  };
  return { move, updates, rejections, cells, collector, timeout, channelEdits: () => channelEdits };
}

test('uncached and ephemeral boards expire through the original interaction', async () => {
  for (const context of ['uncached', 'ephemeral'] as const) {
    const { collector, updates, cells, timeout, channelEdits } = await game(false, 0.99, context);
    collector.stop('time');
    await runSerially('tictactoe:board', async () => {});
    assert.equal(channelEdits(), 0);
    assert.ok(timeout > 0 && timeout < 15 * 60_000);
    assert.match(updates.at(-1)!, /Time ran out/);
    assert.ok(cells().every(cell => cell.disabled));
  }
});

test('a DM board expires without a guild-only rematch button', async () => {
  const { collector, updates, timeout, channelEdits } = await game(false, 0.99, 'dm');
  collector.stop('time');
  await runSerially('tictactoe:board', async () => {});
  assert.equal(channelEdits(), 1);
  assert.equal(timeout, 3_600_000);
  assert.match(updates.at(-1)!, /Time ran out/);
  assert.doesNotMatch(updates.at(-1)!, /tictactoe_again/);
});

test('the bot picks only empty squares and never plays after a human win', async () => {
  const { move, cells, collector, updates } = await game(true);
  await move('x', 8);
  assert.equal(cells()[8]?.emoji.id, X.id);
  assert.equal(cells()[7]?.emoji.id, Circle.id);
  await move('x', 4);
  await move('x', 0);
  assert.equal(cells().filter(cell => cell.emoji.id === Circle.id).length, 2);
  assert.equal(cells().filter(cell => cell.style === ButtonStyle.Success).length, 3);
  assert.ok(cells().every(cell => cell.disabled));
  assert.ok(collector.ended);
  assert.match(updates.at(-1)!, /<@x> wins/);
  assert.match(updates.at(-1)!, /tictactoe_again/);
});

test('a bot can start and end the game on its own legal move', async () => {
  const { move, cells, updates, collector } = await game(true, 0);
  assert.equal(cells()[0]?.emoji.id, Circle.id);
  await move('x', 7);
  await move('x', 8);
  assert.match(updates.at(-1)!, /<@o> wins/);
  assert.ok(collector.ended);
});

test('out-of-turn, occupied and overlapping moves cannot advance the game', async () => {
  const { move, updates, rejections, cells } = await game();
  await move('o', 1);
  await Promise.all([move('x', 0), move('x', 1)]);
  await move('o', 0);
  await move('o', 2);
  assert.equal(updates.length, 3);
  assert.equal(rejections.length, 3);
  assert.equal(cells()[0]?.emoji.id, X.id);
  assert.equal(cells()[2]?.emoji.id, Circle.id);
});

test('a pending turn ping does not block the next legal move', async () => {
  const { move, cells } = await game();
  const pending = Promise.withResolvers<void>();
  const channel = { isSendable: () => true, send: async () => ({ delete: () => pending.promise }) };
  const first = move('x', 0, channel);
  await new Promise(resolve => setImmediate(resolve));
  const second = move('o', 1);
  await new Promise(resolve => setImmediate(resolve));
  const mark = cells()[1]?.emoji.id;
  pending.resolve();
  await Promise.all([first, second]);
  assert.equal(mark, Circle.id);
});

test('a double click against the bot consumes just one human turn', async () => {
  const { move, updates, rejections } = await game(true);
  await Promise.all([move('x', 0), move('x', 1)]);
  assert.equal(updates.length, 2);
  assert.equal(rejections.length, 1);
});

test('a full board without a line ends in a draw', async () => {
  const { move, updates, collector } = await game();
  for (const [index, cell] of [0, 1, 2, 4, 3, 5, 7, 6, 8].entries()) {
    await move(index % 2 ? 'o' : 'x', cell);
  }
  assert.match(updates.at(-1)!, /Draw!/);
  assert.ok(collector.ended);
});
