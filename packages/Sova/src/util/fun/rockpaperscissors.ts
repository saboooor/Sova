import {
  ButtonBuilder, ButtonStyle, type ButtonInteraction, type CommandInteraction, ComponentType,
  ContainerBuilder, MessageFlags, type User,
} from 'discord.js';
import { CheckGreen, RefreshCw } from '~/dict/emoji';
import runSerially from '~/util/guild/runSerially';

const moves = {
  rock: { emoji: '🪨', label: 'Rock', beats: 'scissors' },
  paper: { emoji: '📄', label: 'Paper', beats: 'rock' },
  scissors: { emoji: '✂️', label: 'Scissors', beats: 'paper' },
} as const;
type Move = keyof typeof moves;
const options = Object.keys(moves) as Move[];
const describe = (choice: Move) => `${moves[choice].emoji} ${moves[choice].label}`;

export default async function createRPS(user: User, opponent: User, interaction: ButtonInteraction | CommandInteraction) {
  if (opponent.id === user.id) {
    await error('You played yourself, oh wait, you can\'t.', interaction, true);
    return;
  }

  // Either player can initiate a rematch. Keep the original two seats.
  const players = [user, opponent];
  const choices = new Map<string, Move>();
  if (opponent.bot) choices.set(opponent.id, options[Math.floor(Math.random() * options.length)]!);
  const prefix = `rps|${interaction.id}|`;

  function render(timedOut = false) {
    const first = choices.get(user.id);
    const second = choices.get(opponent.id);
    let result = timedOut ? '## Time ran out!' : '';
    let avatar = user;
    if (first && second) {
      if (first === second) result = `## It's a tie!\nBoth users picked ${describe(first)}!`;
      else {
        const won = moves[first].beats === second;
        avatar = won ? user : opponent;
        result = `## ${avatar} wins!\n${describe(won ? first : second)} wins over ${describe(won ? second : first)}!`;
      }
    }

    const panel = new ContainerBuilder()
      .addSectionComponents(section => section
        .addTextDisplayComponents(
          text => text.setContent('# Rock Paper Scissors'),
          text => text.setContent(`${user} challenged ${opponent} to a game of Rock Paper Scissors!`),
        )
        .setThumbnailAccessory(thumb => thumb.setURL(avatar.displayAvatarURL())),
      )
      .addSeparatorComponents(separator => separator);
    // The persistent rematch handler only runs in cached guilds.
    if (result && interaction.inCachedGuild()) {
      panel.addSectionComponents(section => section
        .addTextDisplayComponents(text => text.setContent(result))
        .setButtonAccessory(button => button
          .setCustomId(`rockpaperscissors_again|${user.id}|${opponent.id}`)
          .setEmoji({ id: RefreshCw.id }).setLabel('Play Again').setStyle(ButtonStyle.Secondary)),
      );
    }
    else if (result) panel.addTextDisplayComponents(text => text.setContent(result));
    else {
      const waiting = players.filter(player => !choices.has(player.id));
      panel.addActionRowComponents(row => row.addComponents(options.map(key => new ButtonBuilder()
        .setCustomId(prefix + key)
        .setEmoji({ name: moves[key].emoji })
        .setLabel(moves[key].label)
        .setStyle(ButtonStyle.Secondary),
      )))
        .addSeparatorComponents(separator => separator)
        .addSectionComponents(section => section
          .addTextDisplayComponents(text => text.setContent(`## Waiting for:\n${waiting.join('\n')}`))
          .setThumbnailAccessory(thumb => thumb.setURL(waiting[0]!.displayAvatarURL())),
        );
    }
    return { components: [panel], flags: MessageFlags.IsComponentsV2 as const };
  }

  const message = await interaction.editReply(render());
  // User-installed and private responses may have no editable channel message.
  // Finish those rounds before the original interaction token expires.
  const useToken = !message.channel || message.flags.has(MessageFlags.Ephemeral);
  const editBoard = (board: ReturnType<typeof render>) => useToken ? interaction.editReply(board) : message.edit(board);
  const collector = message.createMessageComponentCollector<ComponentType.Button>({
    filter: input => input.customId.startsWith(prefix),
    time: useToken ? 14 * 60_000 : 3_600_000,
  });
  const key = `rps:${message.id}`;
  collector.on('collect', input => {
    const choice = options.find(move => prefix + move === input.customId);
    const previous = choices.get(input.user.id);
    const reply = (content: string) => input.reply({ content, flags: MessageFlags.Ephemeral }).catch(err => logger.warn(err));
    if (collector.ended || !choice || !players.some(player => player.id === input.user.id)) {
      void reply('You cannot play in this round.');
      return;
    }
    if (previous) {
      void reply(`You've already selected ${describe(previous)}!`);
      return;
    }

    // Record each choice before waiting on Discord. Only public board edits
    // need to queue, so both players get their private confirmation promptly.
    choices.set(input.user.id, choice);
    void reply(`${CheckGreen.getString()} **Selected ${describe(choice)}!**`);
    if (choices.size === 2) collector.stop('finished');
    const board = render();
    void runSerially(key, () => editBoard(board)).catch(err => logger.warn(err));
  });

  collector.on('end', (_, reason) => {
    if (reason === 'time') void runSerially(key, () => editBoard(render(true))).catch(err => logger.warn(err));
  });
}
