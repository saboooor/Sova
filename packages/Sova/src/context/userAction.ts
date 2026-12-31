import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, DiscordjsError, DiscordjsErrorCodes,
  MessageFlags, StringSelectMenuBuilder,
} from 'discord.js';
import action from '~/util/fun/action';
import type actions from '~/dict/actions.json';
import { X } from '~/dict/emoji';
import type { ContextMenuCommand } from '~/lists/Objects';

const options: Record<keyof typeof actions, [string, string]> = {
  awooga: ['AWOOGA at', '👀'],
  bite: ['Bite', '👅'],
  bonk: ['Bonk', '🔨'],
  giggle: ['Giggle at', '🤭'],
  hug: ['Hug', '🤗'],
  kill: ['Kill', '🔪'],
  kiss: ['Kiss', '😘'],
  lick: ['Lick', '👅'],
  mad: ['Be mad at', '😡'],
  nuzzle: ['Nuzzle', '🤗'],
  stare: ['Stare at', '😐'],
};
const names = Object.keys(options) as (keyof typeof options)[];

export const context: ContextMenuCommand<'User'> = {
  name: 'Do action on user',
  type: 'User',
  async execute(interaction, _, member) {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('action')
      .setPlaceholder('Select an action')
      .addOptions(names.map(name => {
        const [label, emoji] = options[name];
        return { label: `${label} ${member.displayName}`, emoji: { name: emoji }, value: `action_${name}` };
      }));
    const cancel = new ButtonBuilder()
      .setCustomId('cancel').setEmoji({ id: X.id }).setLabel('Cancel').setStyle(ButtonStyle.Danger);
    const response = await interaction.reply({
      content: `Choose an action for **${member.displayName}**. The result will be posted in this channel.`,
      components: [
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu),
        new ActionRowBuilder<ButtonBuilder>().addComponents(cancel),
      ],
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
      withResponse: true,
    });
    const message = response.resource?.message ?? await interaction.fetchReply();
    // One choice consumes this specific prompt, including simultaneous Cancel and select clicks.
    const choice = await message.awaitMessageComponent<ComponentType.Button | ComponentType.StringSelect>({
      filter: input => input.user.id === interaction.user.id
        && (input.isButton() ? input.customId === 'cancel' : input.isStringSelectMenu() && input.customId === 'action'),
      time: 120_000,
    }).catch(err => {
      if (err instanceof DiscordjsError && err.code === DiscordjsErrorCodes.InteractionCollectorError) return;
      throw err;
    });
    if (!choice) {
      await interaction.editReply({ content: 'This menu expired. Open the action menu again to choose an action.', components: [] });
      return;
    }
    if (choice.isButton()) {
      await choice.update({ content: 'Action cancelled.', components: [] });
      return;
    }
    const name = names.find(key => `action_${key}` === choice.values[0]);
    if (!name) {
      await choice.update({ content: 'That action is unavailable. Open the action menu again.', components: [] });
      return;
    }

    try { await action(choice, name, member); }
    catch (err) { await error(err, choice); }
    finally { await interaction.deleteReply().catch(err => logger.warn(err)); }
  },
};
