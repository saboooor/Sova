import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import manageTicket from '~/util/tickets/manageTicket';

export const manageuser: Command<'cached'> = {
  name: ['add', 'remove'],
  description: '{NAME} a member in this ticket',
  defer: true,
  flags: ['Ephemeral'],
  cmd: cmd => guildOnly(cmd)
    .addUserOption(option => option.setName('user').setDescription('The member whose access to change').setRequired(true)),
  async execute(interaction) {
    const operation = interaction.commandName === 'add' ? 'add-user' : 'remove-user';
    await interaction.editReply(await manageTicket(interaction.member, interaction.channel, operation, interaction.options.getMember('user')));
  },
};
