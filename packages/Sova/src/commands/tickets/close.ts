import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import manageTicket from '~/util/tickets/manageTicket';

export const close: Command<'cached'> = {
  description: 'Close this support ticket',
  defer: true,
  flags: ['Ephemeral'],
  cmd: cmd => guildOnly(cmd).addStringOption(option => option.setName('reason')
    .setDescription('Why this ticket is closing. Shared with participants and staff.').setMaxLength(1024)),
  async execute(interaction) {
    const reason = interaction.options.getString('reason');
    await interaction.editReply(await manageTicket(interaction.member, interaction.channel, 'close', undefined, reason));
  },
};
