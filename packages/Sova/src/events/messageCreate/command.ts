import { Client, Message } from 'discord.js';
import checkPerms, { type PermissionChannel } from '~/util/misc/checkPerms';
import commands from '~/lists/cmdsprivate';

export default async (client: Client<true>, message: Message<true>) => {
  if (message.webhookId || message.author.bot || !message.guild) return;
  if (!message.content.startsWith(`${client.user}`)) return;

  const [, name, ...args] = message.content.split(' ');
  if (!name) return;

  // Channel permission resolution is only needed for a potential command.
  const me = message.guild.members.me;
  if (!me || checkPerms(['SendMessages', 'ReadMessageHistory'], me, message.channel as PermissionChannel)) return;

  const command = commands.get(name.toLowerCase());
  if (!command) {
    const himsg = await message.reply({ content: `## Hi! I'm ${client.user?.username}\nDo a /help command for help!` });
    setTimeout(() => { himsg.delete().catch(err => logger.error(err)); }, 10000);
    return;
  }

  // Check if user has dev in Luminescent Discord Server
  if (!message.member) return;
  const luminescent = client.guilds.cache.get('811354612547190794');
  const luminescentMember = luminescent?.members.cache.get(message.member.id);
  if (luminescentMember ? !luminescentMember.roles.cache.has('839158574138523689') : true) return;

  // Log
  logger.info(`${message.author.username} issued message command: ${message.content}, in ${message.guild.name}`);

  // execute the command
  try { await command.execute(message, args, client); }
  catch (err) {
    message.reply('This command has ran into an error.');
    logger.error(err);
  }
};