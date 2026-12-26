import type { Client, ContextMenuCommandInteraction } from 'discord.js';
import checkPerms from '~/util/misc/checkPerms';
import contextcommands from '~/lists/context';

export default async (client: Client<true>, interaction: ContextMenuCommandInteraction) => {
  if (!interaction.isContextMenuCommand()) return;
  const command = contextcommands.get(interaction.commandName);
  if (!command) return;

  try {
    if (command.botPerms && interaction.inCachedGuild()) {
      const permCheck = checkPerms(command.botPerms, interaction.guild.members.me!);
      if (permCheck) return error(permCheck, interaction, true);
    }

    logger.info(`${interaction.user.username} issued context menu command: '${command.name}' with target: ${interaction.targetId}, in ${interaction.guild?.name ?? 'DMs'}`);
    if (command.type === 'Message' && interaction.isMessageContextMenuCommand()) {
      if (command.defer) await interaction.deferReply({ flags: command.flags });
      await command.execute(interaction, client, interaction.targetMessage);
    }
    else if (command.type === 'User' && interaction.isUserContextMenuCommand()) {
      if (!interaction.inCachedGuild()) {
        await interaction.reply({ content: 'Use this action on a member of a server where Sova is installed.', flags: ['Ephemeral'] });
        return;
      }
      if (command.defer) await interaction.deferReply({ flags: command.flags });
      const member = interaction.targetMember ?? await interaction.guild.members.fetch(interaction.targetId);
      await command.execute(interaction, client, member);
    }
  }
  catch (err) {
    await error(err, interaction);
  }
};
