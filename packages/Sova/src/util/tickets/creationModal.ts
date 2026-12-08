import { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';

export default function creationModal() {
  return new ModalBuilder().setCustomId('ticket_create').setTitle('Open a ticket')
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId('description').setLabel('What do you need help with?')
        .setStyle(TextInputStyle.Paragraph).setMaxLength(1024),
    ));
}
