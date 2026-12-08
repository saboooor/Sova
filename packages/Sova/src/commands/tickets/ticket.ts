import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import creationModal from '~/util/tickets/creationModal';

export const ticket: Command<'cached'> = {
  description: 'Open a private support ticket',
  cmd: guildOnly,
  async execute(interaction) {
    await interaction.showModal(creationModal());
  },
};
