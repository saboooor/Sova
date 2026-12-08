import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import manageTicket from '~/util/tickets/manageTicket';

export const open: Command<'cached'> = {
  description: 'Reopen this support ticket',
  defer: true,
  flags: ['Ephemeral'],
  cmd: guildOnly,
  async execute(interaction) {
    await interaction.editReply(await manageTicket(interaction.member, interaction.channel, 'reopen'));
  },
};
