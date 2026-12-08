import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import manageTicket from '~/util/tickets/manageTicket';

export const deleteticket: Command<'cached'> = {
  name: 'delete',
  description: 'Delete this closed support ticket',
  defer: true,
  flags: ['Ephemeral'],
  cmd: guildOnly,
  async execute(interaction) {
    await interaction.editReply(await manageTicket(interaction.member, interaction.channel, 'delete'));
  },
};
