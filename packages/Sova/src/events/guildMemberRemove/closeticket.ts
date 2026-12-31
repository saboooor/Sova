import type { Client, GuildMember, PartialGuildMember } from 'discord.js';
import { closeTicketOnLeave } from '~/util/tickets/manageTicket';

export default async (_client: Client, member: GuildMember | PartialGuildMember) => {
  const bot = member.guild.members.me;
  if (bot) await closeTicketOnLeave(bot, member.id);
};
