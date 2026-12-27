import type { ContextMenuCommand } from '~/lists/Objects';
import rawReply from '~/util/messages/rawReply';

export const context: ContextMenuCommand<'Message'> = {
  name: 'Get Raw Message',
  defer: true,
  flags: ['Ephemeral'],
  type: 'Message',
  async execute(interaction, _, message) {
    await interaction.editReply(message.content
      ? rawReply(message.content, 'md')
      : 'There is no text in this message!');
  },
};
