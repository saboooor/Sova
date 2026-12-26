import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type ButtonInteraction, type Client, MessageFlags } from 'discord.js';
import rematch from '../src/util/fun/rematch';

function game({ bot = false, blocked = false, absent = false } = {}) {
  const starts: string[][] = [];
  const invites: string[] = [];
  const replies: { content: string; flags: MessageFlags }[] = [];
  const fetched: string[] = [];
  const button = rematch('tictactoe', 'Tic Tac Toe', async (a, b) => { starts.push([a.id, b.id]); });
  const player = (id: string) => ({
    id, bot, displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/3.png', toString: () => `<@${id}>`,
    async send(payload: unknown) {
      if (blocked) throw new Error('DMs disabled');
      invites.push(JSON.stringify(payload));
    },
  });
  const reply = async (payload: typeof replies[number]) => { replies.push(payload); };
  const play = (id: string, args = ['a', 'b']) => button.execute({
    isButton: () => true, user: player(id), message: { id: 'board', url: 'https://discord.com/channels/1/2/3' },
    guild: { members: { async fetch(otherId: string) {
      fetched.push(otherId);
      if (absent) throw new Error('left');
      return { user: player(otherId) };
    } } },
    reply, followUp: reply, deferUpdate: async () => {},
  } as unknown as ButtonInteraction<'cached'>, {} as Client<true>, args);
  return { starts, invites, replies, fetched, play };
}

test('either player can request the original pairing with a single member lookup', async () => {
  const { play, fetched, starts, invites } = game();
  await play('b');
  assert.deepEqual(fetched, ['a']);
  assert.deepEqual(starts, [['a', 'b']]);
  assert.match(invites[0]!, /<@b> wants to play again/);
  assert.match(invites[0]!, /Play Tic Tac Toe/);
  assert.ok(invites[0]!.includes('https://discord.com/channels/1/2/3'));
});

test('overlapping rematch requests start one game and notify once', async () => {
  const { play, starts, invites, replies } = game();
  await Promise.all([play('a'), play('b')]);
  assert.equal(starts.length, 1);
  assert.equal(invites.length, 1);
  assert.match(replies[0]!.content, /already starting/);
  assert.equal(replies[0]!.flags, MessageFlags.Ephemeral);
});

test('invalid buttons, spectators and missing opponents cannot start a game', async () => {
  const { play, starts, fetched, replies } = game({ absent: true });
  await play('a', []);
  await play('other');
  await play('a');
  assert.deepEqual(fetched, ['b']);
  assert.equal(starts.length, 0);
  assert.equal(replies.length, 3);
  assert.ok(replies.every(reply => reply.flags === MessageFlags.Ephemeral));
});

test('bots receive no invitation and closed DMs leave the game playable', async () => {
  const bot = game({ bot: true });
  await bot.play('a');
  assert.equal(bot.invites.length, 0);
  assert.equal(bot.starts.length, 1);
  const blocked = game({ blocked: true });
  await blocked.play('a');
  assert.equal(blocked.starts.length, 1);
  assert.match(blocked.replies[0]!.content, /game started/);
});
