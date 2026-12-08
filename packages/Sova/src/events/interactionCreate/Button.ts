import { ButtonInteraction, Client, StringSelectMenuInteraction } from 'discord.js';
import checkPerms from '~/util/misc/checkPerms';
import buttons from '~/lists/buttons';

export default async (client: Client<true>, interaction: ButtonInteraction | StringSelectMenuInteraction) => {
  // Check if interaction is button
  if (!interaction.isButton() && !interaction.isStringSelectMenu()) return;
  if (!interaction.inCachedGuild()) return;

  // There may be extra data along with the customId, so we split it and get the first part as the id
  const IdWithArgs = interaction instanceof StringSelectMenuInteraction
    ? interaction.values[0]
    : interaction.customId;
  const Id = IdWithArgs?.split('|')[0];
  const args = IdWithArgs?.split('|').slice(1);
  if (!Id) return;

  // Log every button interaction
  logger.info(`${interaction.user.username} clicked button with id: ${IdWithArgs}, in ${interaction.guild.name}`);

  // Get the button from the available buttons in the bot, if there isn't one, just return because discord will throw an error itself
  const button = buttons.get(Id);
  if (!button) return;

  // Check if bot has the permissions necessary in the guild to run the command
  if (button.botPerms) {
    const permCheck = checkPerms(button.botPerms, interaction.guild.members.me!);
    if (permCheck) return error(permCheck, interaction, true);
  }

  // Log
  logger.info(`${interaction.user.username} clicked long-term button: ${button.name}, in ${interaction.guild.name}`);

  // Defer and execute the button
  try {
    if (button.defer) await interaction[button.defer == 'reply' ? 'deferReply' : 'deferUpdate'](button.defer === 'update' ? {} : { flags: button.flags });
    await button.execute(interaction, client, args);
  }
  catch (err) {
    await error(err, interaction);
  }
};
