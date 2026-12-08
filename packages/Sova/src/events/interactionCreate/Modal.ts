import { Client, InteractionType, ModalSubmitInteraction } from 'discord.js';
import modals from '~/lists/modals';

export default async (client: Client<true>, interaction: ModalSubmitInteraction) => {
  // Check if interaction is modal
  if (interaction.type != InteractionType.ModalSubmit) return;
  if (!interaction.inCachedGuild()) return;

  // There may be extra data along with the customId, so we split it and get the first part as the id
  const IdWithArgs = interaction.customId;
  const Id = IdWithArgs?.split('|')[0];
  const args = IdWithArgs?.split('|').slice(1);
  if (!Id) return;

  const modal = modals.get(Id);
  if (!modal) return;

  // Defer and execute the modal
  try {
    logger.info(`${interaction.user.username} submitted modal: ${modal.name}, in ${interaction.guild.name}`);
    if (modal.defer) await interaction[modal.defer == 'reply' ? 'deferReply' : 'deferUpdate'](modal.defer === 'update' ? {} : { flags: modal.flags });
    await modal.execute(interaction, client, args);
  }
  catch (err) {
    await error(err, interaction);
  }
};
