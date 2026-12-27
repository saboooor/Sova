import {
  ActionRowBuilder, ButtonBuilder, type ButtonInteraction, ButtonStyle, type CommandInteraction,
  ComponentType, ContainerBuilder, MessageFlags, type User,
} from 'discord.js';
import { X, Circle, Empty, RefreshCw } from '~/dict/emoji';
import runSerially from '~/util/guild/runSerially';

type Mark = 'X' | 'O';
type Board = (Mark | null)[];
const lines: [number, number, number][] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function winningLine(board: Board) {
  return lines.find(([a, b, c]) => board[a] && board[a] === board[b] && board[a] === board[c]);
}

function botMove(board: Board) {
  const available = board.flatMap((mark, cell) => mark ? [] : [cell]);
  if (!available.length || winningLine(board)) return;
  board[available[Math.floor(Math.random() * available.length)]!] = 'O';
}

export default async function createTicTacToe(xUser: User, oUser: User, interaction: ButtonInteraction | CommandInteraction) {
  const players = { X: xUser, O: oUser };
  let board: Board = Array(9).fill(null);
  let turn: Mark = Math.random() < 0.5 ? 'O' : 'X';
  if (oUser.bot && turn === 'O') {
    botMove(board);
    turn = 'X';
  }

  const prefix = `ttt|${interaction.id}|`;
  const turnId = (cells: Board) => `${prefix}${cells.filter(Boolean).length}|`;

  function render(cells: Board, next: Mark, timedOut = false) {
    const line = winningLine(cells);
    const winner = line && cells[line[0]];
    const finished = timedOut || !!winner || !cells.includes(null);
    const title = timedOut ? 'Time ran out!' : winner ? `${players[winner]} wins!`
      : finished ? 'Draw!' : `${next}'s turn\n${players[next]}`;
    const id = turnId(cells);
    const rows = [0, 3, 6].map(start => new ActionRowBuilder<ButtonBuilder>().addComponents(
      cells.slice(start, start + 3).map((mark, index) => {
        const cell = start + index;
        const style = mark === 'X' ? ButtonStyle.Danger : mark === 'O' ? ButtonStyle.Primary : ButtonStyle.Secondary;
        return new ButtonBuilder()
          .setCustomId(id + cell)
          .setStyle(line?.includes(cell) ? ButtonStyle.Success : style)
          .setEmoji({ id: mark === 'X' ? X.id : mark === 'O' ? Circle.id : Empty.id })
          .setDisabled(finished || !!mark);
      }),
    ));
    const panel = new ContainerBuilder()
      .setAccentColor(finished && !winner ? 0x2f3136 : (winner ?? next) === 'X' ? 0xff0000 : 0x00ff00)
      .addSectionComponents(section => {
        section.addTextDisplayComponents(text => text.setContent(`## ${title}`));
        // The persistent rematch handler only runs in cached guilds.
        if (!finished || !interaction.inCachedGuild()) {
          return section.setThumbnailAccessory(thumb => thumb.setURL(players[winner ?? next].displayAvatarURL()));
        }
        return section.setButtonAccessory(button => button
          .setCustomId(`tictactoe_again|${xUser.id}|${oUser.id}`)
          .setEmoji({ id: RefreshCw.id }).setLabel('Play Again').setStyle(ButtonStyle.Secondary));
      })
      .addSeparatorComponents(separator => separator)
      .addActionRowComponents(rows)
      .addSeparatorComponents(separator => separator)
      .addTextDisplayComponents(text => text.setContent(`**X:** ${xUser}\n**O:** ${oUser}`));
    return { components: [panel], flags: MessageFlags.IsComponentsV2 as const };
  }

  const message = await interaction.editReply(render(board, turn));
  // Without an editable channel message, finish before the interaction token expires.
  const useToken = !message.channel || message.flags.has(MessageFlags.Ephemeral);
  const collector = message.createMessageComponentCollector<ComponentType.Button>({
    filter: input => input.customId.startsWith(prefix),
    time: useToken ? 14 * 60_000 : 3_600_000,
  });
  const key = `tictactoe:${message.id}`;
  collector.on('collect', input => {
    void runSerially(key, async () => {
      // Validate the move inside the queue. Two clicks can arrive before
      // Discord acknowledges the first one, even when playing against the bot.
      const cell = Number(input.customId.split('|').at(-1));
      if (collector.ended || players[turn].id !== input.user.id || board[cell] !== null || input.customId !== turnId(board) + cell) {
        await input.reply({ content: 'That move is no longer available or it is not your turn.', flags: MessageFlags.Ephemeral });
        return;
      }

      const cells = [...board];
      cells[cell] = turn;
      if (oUser.bot) botMove(cells);
      const next = turn === 'O' || oUser.bot ? 'X' : 'O';
      await input.update(render(cells, next));
      board = cells;
      turn = next;
      if (winningLine(board) || !board.includes(null)) {
        collector.stop('finished');
        return;
      }
      return cells;
    }).then(async moved => {
      // A slow notification must not block acknowledgement of the next move.
      if (useToken || board !== moved || collector.ended || oUser.bot || !input.channel?.isSendable()) return;
      const ping = await input.channel.send({ content: `${players[turn]}`, allowedMentions: { users: [players[turn].id] } });
      await ping.delete();
    }).catch(err => logger.warn(err));
  });

  collector.on('end', (_, reason) => {
    if (reason !== 'time') return;
    void runSerially(key, async () => {
      if (winningLine(board) || !board.includes(null)) return;
      const expired = render(board, turn, true);
      if (useToken) await interaction.editReply(expired);
      else await message.edit(expired);
    }).catch(err => logger.warn(err));
  });
}
