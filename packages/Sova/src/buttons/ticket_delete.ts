import type { Button } from '~/lists/Objects';
import manageTicket from '~/util/tickets/manageTicket';

export const delete_ticket: Button<'cached'> = {
  defer: 'reply',
  flags: ['Ephemeral'],
  async execute(interaction) {
    await interaction.editReply(await manageTicket(interaction.member, interaction.channel, 'delete'));
  },
};
