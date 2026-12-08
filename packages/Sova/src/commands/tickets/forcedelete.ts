import { PermissionFlagsBits } from 'discord.js';
import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import manageTicket from '~/util/tickets/manageTicket';

export const forcedelete: Command<'cached'> = {
  description: 'Delete this ticket even if it is open',
  defer: true,
  flags: ['Ephemeral'],
  cmd: cmd => guildOnly(cmd, PermissionFlagsBits.Administrator),
  async execute(interaction) {
    await interaction.editReply(await manageTicket(interaction.member, interaction.channel, 'force-delete'));
  },
};
