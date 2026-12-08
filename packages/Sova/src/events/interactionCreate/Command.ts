import { Collection, Client, CommandInteraction, EmbedBuilder } from 'discord.js';
import checkPerms from '~/util/misc/checkPerms';
import slashcommands, { cooldowns } from '~/lists/cmds';
import cooldownMessages from '~/dict/cooldown.json';

export default async (client: Client<true>, interaction: CommandInteraction) => {
  // Check if interaction is command
  if (!interaction.isChatInputCommand() || interaction.commandGuildId) return;
  if (interaction.inGuild() && !interaction.inCachedGuild()) await interaction.guild?.fetch();

  // Get the command from the available slash cmds in the bot, if there isn't one, just return because discord will throw an error itself
  const command = slashcommands.get(interaction.commandName);
  if (!command) return;

  // Get cooldowns and check if cooldown exists, if not, create it
  if (!cooldowns.has(command.name!)) cooldowns.set(command.name!, new Collection());

  // Get current timestamp and the command's last used timestamps
  const now = Date.now();
  const timestamps = cooldowns.get(command.name!) as Collection<string, number>;

  // Calculate the cooldown in milliseconds (default is 3600 miliseconds, idk why)
  const cooldownAmount = (command.cooldown || 3) * 1200;

  // Check if user is in the last used timestamp
  if (timestamps.has(interaction.user.id)) {
    // Get a random cooldown message
    const random = Math.floor(Math.random() * cooldownMessages.length);

    // Get cooldown expiration timestamp
    const expirationTime = timestamps.get(interaction.user.id)! + cooldownAmount;

    // If cooldown expiration hasn't passed, send cooldown message
    if (now < expirationTime) {
      const timeLeft = (expirationTime - now) / 1000;
      const cooldownEmbed = new EmbedBuilder()
        .setColor('Random')
        .setTitle(cooldownMessages[random]!)
        .setDescription(`wait ${timeLeft.toFixed(1)} more seconds before reusing the ${command.name} command.`);
      return interaction.reply({ embeds: [cooldownEmbed], flags: ['Ephemeral'] });
    }
  }

  // Set last used timestamp to now for user and delete the timestamp after cooldown passes
  timestamps.set(interaction.user.id, now);
  setTimeout(() => timestamps.delete(interaction.user.id), cooldownAmount);

  // Log
  logger.info(`${interaction.user.username} issued slash command: /${interaction.commandName} ${interaction.options.getSubcommand(false) ?? ''} in ${interaction.guild?.name ?? 'DMs'}`.replace(' ,', ','));

  // Check if user has the permissions necessary in the channel to use the command
  if (command.channelPermissions && interaction.inCachedGuild()) {
    const permCheck = checkPerms(command.channelPermissions, interaction.member, interaction.channel!);
    if (permCheck) return error(permCheck, interaction, true);
  }

  // Check if bot has the permissions necessary in the channel to run the command
  // if it's in dms, we don't need to check for any permissions
  if (command.botChannelPerms && interaction.inCachedGuild()) {
    const permCheck = checkPerms(command.botChannelPerms, interaction.guild.members.me!, interaction.channel!);
    if (permCheck) return error(permCheck, interaction, true);
  }

  // Check if bot has the permissions necessary in the guild to run the command
  if (command.botPerms && interaction.inCachedGuild()) {
    const permCheck = checkPerms(command.botPerms, interaction.guild.members.me!);
    if (permCheck) return error(permCheck, interaction, true);
  }

  // Defer and execute the command
  try {
    if (command.defer) await interaction.deferReply({ flags: command.flags });
    await command.execute(interaction, client);
  }
  catch (err) {
    await error(err, interaction);
  }
};
