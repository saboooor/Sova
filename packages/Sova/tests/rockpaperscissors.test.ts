import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { type ButtonInteraction, MessageFlags, type User } from 'discord.js';
import createRPS from '../src/util/fun/rockpaperscissors';
import runSerially from '../src/util/guild/runSerially';

async function round(bot = false, cached = true, inGuild = true) {
  const player = (id: string, bot = false) => ({
    id, bot, toString: () => `<@${id}>`, displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png',
  }) as unknown as User;
  const first = player('one');
  const second = player('two', bot);
  const boards: string[] = [];
  const responses: { content: string; flags: MessageFlags }[] = [];
  const events = new EventEmitter();
  const collector = Object.assign(events, {
    ended: false,
    stop(reason: string) { this.ended = true; events.emit('end', [], reason); },
  });
  let timeout = 0;
  let channelEdits = 0;
  const message = {
    id: 'board',
    channel: cached ? {} : null,
    flags: { has: () => false },
    createMessageComponentCollector: ({ time }: { time: number }) => {
      timeout = time;
      return collector;
    },
    async edit(payload: unknown) {
      channelEdits++;
      await Promise.resolve();
      boards.push(JSON.stringify(payload));
    },
  };
  const interaction = {
    user: bot ? first : second, id: 'rematch',
    inCachedGuild: () => inGuild && cached,
    async editReply(payload: unknown) {
      boards.push(JSON.stringify(payload));
      return message;
    },
  } as unknown as ButtonInteraction;
  await createRPS(first, second, interaction);
  const play = (id: string, move: string) => events.emit('collect', {
    user: { id }, customId: `rps|rematch|${move}`,
    reply: async (payload: typeof responses[number]) => responses.push(payload),
  });
  const flush = () => runSerially('rps:board', async () => {});
  return { play, flush, boards, responses, collector, timeout, channelEdits: () => channelEdits };
}

test('uncached channels use the interaction for moves and expiry before its token expires', async () => {
  const { play, flush, boards, collector, timeout, channelEdits } = await round(false, false);
  play('one', 'rock');
  await flush();
  assert.match(boards.at(-1)!, /Waiting for/);
  collector.stop('time');
  await flush();
  assert.match(boards.at(-1)!, /Time ran out/);
  assert.doesNotMatch(boards.at(-1)!, /rockpaperscissors_again/);
  assert.equal(channelEdits(), 0);
  assert.ok(timeout > 0 && timeout < 15 * 60_000);
});

test('a completed DM round shows the result without a guild-only rematch button', async () => {
  const { play, flush, boards } = await round(false, true, false);
  play('one', 'rock');
  play('two', 'scissors');
  await flush();
  assert.match(boards.at(-1)!, /<@one> wins/);
  assert.doesNotMatch(boards.at(-1)!, /rockpaperscissors_again/);
});

test('a rematch initiated by player two still waits for both players', async () => {
  const { play, flush, boards, responses, collector } = await round();
  assert.match(boards[0]!, /<@one> challenged <@two>/);
  play('two', 'scissors');
  play('two', 'rock');
  play('spectator', 'paper');
  await flush();
  assert.equal(boards.length, 2);
  assert.match(boards[1]!, /Waiting for:\\n<@one>/);
  assert.doesNotMatch(boards[1]!, /wins|tie!|Selected/);
  assert.match(responses[1]!.content, /already selected .*Scissors/);
  assert.match(responses[2]!.content, /cannot play/);
  assert.ok(responses.every(response => response.flags === MessageFlags.Ephemeral));
  play('one', 'paper');
  await flush();
  assert.ok(collector.ended);
  assert.match(boards[2]!, /<@two> wins!/);
  assert.match(boards[2]!, /rockpaperscissors_again\|one\|two/);
});

test('simultaneous submissions produce one final result after the waiting board', async () => {
  for (const [first, second] of [['rock', 'scissors'], ['scissors', 'paper'], ['paper', 'rock']] as const) {
    const { play, flush, boards } = await round();
    play('one', first);
    play('two', second);
    await flush();
    assert.equal(boards.filter(board => board.includes('wins!')).length, 1);
    assert.match(boards.at(-1)!, /<@one> wins!/);
    assert.doesNotMatch(boards.at(-1)!, /Waiting for|rps\|rematch\|/);
  }
});

test('ties and bot opponents finish without another turn', async () => {
  const game = await round();
  game.play('one', 'paper');
  game.play('two', 'paper');
  await game.flush();
  assert.match(game.boards.at(-1)!, /tie!/);

  const bot = await round(true);
  assert.match(bot.boards[0]!, /Waiting for:\\n<@one>"/);
  bot.play('one', 'rock');
  await bot.flush();
  assert.ok(bot.collector.ended);
  assert.match(bot.boards.at(-1)!, /wins!|tie!/);
});

test('a timeout removes dead buttons without revealing the first move', async () => {
  const { play, flush, boards, collector } = await round();
  play('one', 'rock');
  collector.stop('time');
  await flush();
  assert.match(boards.at(-1)!, /Time ran out!/);
  assert.match(boards.at(-1)!, /Play Again/);
  assert.doesNotMatch(boards.at(-1)!, /🪨|rps\|rematch\|/);
});
