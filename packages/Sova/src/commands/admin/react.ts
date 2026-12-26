import { InteractionContextType, messageLink, PermissionsBitField } from 'discord.js';
import { Command } from '~/lists/Objects';
import { CheckGreen } from '~/dict/emoji';

const maxEmojiLength = 100;

export const react: Command = {
  description: 'Add a reaction to a message',
  defer: true,
  cmd: cmd => cmd
    .addStringOption(stringOption => stringOption
      .setName('id')
      .setDescription('The ID of the message to add the reaction to')
      .setRequired(true),
    )
    .addStringOption(stringOption => stringOption
      .setName('emoji')
      .setDescription('The emoji to react with')
      .setMaxLength(maxEmojiLength)
      .setRequired(true),
    )
    .setDefaultMemberPermissions(
      PermissionsBitField.Flags.ManageMessages,
    )
    .setContexts(
      InteractionContextType.Guild,
      InteractionContextType.BotDM,
    ),
  flags: ['Ephemeral'],
  botChannelPerms: ['AddReactions', 'ReadMessageHistory'],
  async execute(interaction) {
    const messageId = interaction.options.getString('id', true).trim();
    const emoji = interaction.options.getString('emoji', true).trim();
    const { channel, guildId } = interaction;
    if (!channel || !/^\d{17,20}$/.test(messageId)) {
      await interaction.editReply('Enter the ID of a message in this channel.');
      return;
    }
    if (!emoji || emoji.length > maxEmojiLength) {
      await interaction.editReply('Enter a single emoji to react with.');
      return;
    }

    try {
      await channel.messages.react(messageId, emoji);
    }
    catch {
      await interaction.editReply('I could not add that reaction. Check the message ID, my channel permissions and whether I can use that emoji.');
      return;
    }

    const link = guildId ? messageLink(channel.id, messageId, guildId) : messageLink(channel.id, messageId);
    await interaction.editReply({
      content: `${CheckGreen.getString()} **Added reaction ${emoji} to [this message](${link})!**`,
      allowedMentions: { parse: [] },
    });
  },
};
