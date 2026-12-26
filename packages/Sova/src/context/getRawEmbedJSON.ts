import type { ContextMenuCommand } from '~/lists/Objects';
import rawReply from '~/util/messages/rawReply';

export const context: ContextMenuCommand<'Message'> = {
  name: 'Get Raw Embed JSON',
  defer: true,
  flags: ['Ephemeral'],
  type: 'Message',
  async execute(interaction, _, message) {
    const { embeds } = message;
    await interaction.editReply(embeds.length
      ? rawReply(JSON.stringify(embeds.length === 1 ? embeds[0] : embeds, null, 2), 'json')
      : 'There is no embed in this message!');
  },
};
