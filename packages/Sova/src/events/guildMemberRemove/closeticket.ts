import type { Client, GuildMember, PartialGuildMember } from 'discord.js';
import { db } from '~/util/db/drizzle';
import manageTicket from '~/util/tickets/manageTicket';
import { openTicketsFor } from '~/util/tickets/openTicket';

export default async (_client: Client, member: GuildMember | PartialGuildMember) => {
  const bot = member.guild.members.me;
  if (!bot) return;
  const tickets = await db.query.tickets.findMany({ where: openTicketsFor(member.guild.id, member.id) });
  for (const ticket of tickets) {
    const channel = member.guild.channels.cache.get(ticket.channelId);
    if (channel?.isTextBased()) await manageTicket(bot, channel, 'close', undefined, 'The ticket opener left the server.');
  }
};
