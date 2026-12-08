import type { Button } from '~/lists/Objects';
import creationModal from '~/util/tickets/creationModal';

export const create_ticket: Button = {
  async execute(interaction) {
    if (interaction.inCachedGuild()) await interaction.showModal(creationModal());
  },
};
