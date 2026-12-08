import type { Client, MessageReaction, PartialMessageReaction, PartialUser, User } from 'discord.js';
import manageTicket from '~/util/tickets/manageTicket';
import openTicket from '~/util/tickets/openTicket';

const actions = {
  '🎫': { title: 'Need help? No problem!', operation: 'create' },
  '🔒': { title: 'Ticket Created', operation: 'close' },
  '🔊': { title: 'Ticket Created', operation: 'voice' },
  '🔓': { title: 'Closed ', operation: 'reopen' },
  '⛔': { title: 'Closed ', operation: 'delete' },
} as const;

export default async (client: Client<true>, reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) => {
  const action = actions[reaction.emoji.name as keyof typeof actions];
  if (!action || user.bot || !reaction.message.guild) return;
  const message = reaction.message.partial ? await reaction.message.fetch().catch(() => null) : reaction.message;
  if (!message?.inGuild() || message.author.id !== client.user.id || !message.embeds[0]?.title?.startsWith(action.title)) return;
  const member = await message.guild.members.fetch(user.id).catch(() => null);
  if (!member || member.user.bot) return;

  const result = action.operation === 'create'
    ? await openTicket(member)
    : await manageTicket(member, message.channel, action.operation);
  await reaction.users.remove(user.id).catch(err => logger.warn(err));
  if (action.operation === 'create') await member.send(result).catch(err => logger.warn(err));
};
