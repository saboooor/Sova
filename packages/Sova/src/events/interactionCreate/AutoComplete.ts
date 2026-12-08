import { AutocompleteInteraction, Client } from 'discord.js';
import slashcommands from '~/lists/cmds';

export default async (client: Client<true>, interaction: AutocompleteInteraction) => {
  // Check if the interaction is autocomplete
  if (!(interaction instanceof AutocompleteInteraction) || interaction.commandGuildId) return;

  // Get the command from the available commands in the bot
  const command = slashcommands.get(interaction.commandName);
  if (!command || !command.autoComplete) return;

  // if autocomplete is set then execute it
  try { await command.autoComplete(client, interaction); }
  catch (err) {
    logger.warn(err);
    if (!interaction.responded) await interaction.respond([]).catch(err => logger.warn(err));
  }
};