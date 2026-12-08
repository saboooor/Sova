import type { Modal } from '~/lists/Objects';
import openTicket from '~/util/tickets/openTicket';

export const ticket_create: Modal<'cached'> = {
  defer: 'reply',
  flags: ['Ephemeral'],
  async execute(interaction) {
    await interaction.editReply(await openTicket(interaction.member, interaction.fields.getTextInputValue('description')));
  },
};
