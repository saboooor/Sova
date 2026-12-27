import { ApplicationIntegrationType, InteractionContextType, PermissionsBitField } from 'discord.js';
import getMessages from '~/util/messages/getMessages';
import { CheckGreen, Loading } from '~/dict/emoji';
import { Command } from '~/lists/Objects';

export const clear: Command<'cached'> = {
  description: 'Delete multiple messages at once',
  defer: true,
  flags: ['Ephemeral'],
  cmd: cmd => cmd
    .addIntegerOption(numberOption => numberOption
      .setName('scope')
      .setDescription('How many recent messages to search')
      .setRequired(true)
      .setMinValue(1)
      .setMaxValue(1000),
    )
    .addUserOption(userOption => userOption
      .setName('user')
      .setDescription('Filters the messages to only messages authored by this user'),
    )
    .addStringOption(stringOption => stringOption
      .setName('text')
      .setDescription('Filters the messages to only messages that contain this content'),
    )
    .addStringOption(stringOption => stringOption
      .setName('until')
      .setDescription('Only clear messages sent after this message ID'),
    )
    .setDefaultMemberPermissions(
      PermissionsBitField.Flags.ManageMessages,
    )
    .setContexts(
      InteractionContextType.Guild,
    )
    .setIntegrationTypes(
      ApplicationIntegrationType.GuildInstall,
    ),
  channelPermissions: ['ManageMessages'],
  botChannelPerms: ['ManageMessages', 'ReadMessageHistory'],
  async execute(interaction) {
    const scope = interaction.options.getInteger('scope', true);
    const until = interaction.options.getString('until');
    if (until !== null && !/^[1-9]\d{16,19}$/.test(until)) {
      await interaction.editReply({ content: 'Enter a valid message ID for the until option.' });
      return;
    }

    const channel = interaction.channel;
    if (!channel) {
      await interaction.editReply({ content: 'I cannot access the messages in this channel.' });
      return;
    }
    const user = interaction.options.getUser('user');
    const text = interaction.options.getString('text');
    const chunks = await getMessages<true>(channel, scope, until ?? undefined);
    let cleared = 0;
    for (const [index, chunk] of chunks.entries()) {
      const matches = chunk.filter(msg => (!user || msg.author.id === user.id)
        && (!text || msg.content.includes(text)) && msg.bulkDeletable);
      if (!matches.size) continue;

      if (chunks.length > 1) {
        await interaction.editReply({ content: `${Loading.getString()} **Removing batch ${index + 1} of ${chunks.length}...**` });
      }
      try {
        const deleted = await channel.bulkDelete(matches, true);
        cleared += deleted.size;
      }
      catch (err) {
        logger.warn(err);
        await interaction.editReply({ content: `Clear stopped after deleting ${cleared} messages. I couldn't delete the next batch.` });
        return;
      }
    }

    if (!cleared) {
      await interaction.editReply({ content: 'No messages in that scope matched the filters and could be bulk deleted.' });
      return;
    }
    await interaction.editReply({ content: `${CheckGreen.getString()} **Cleared ${cleared} messages!**` });
    logger.info(`Cleared ${cleared} messages from #${channel.name} in ${interaction.guild.name}`);
  },
};
