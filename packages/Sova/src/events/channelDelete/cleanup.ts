import { eq } from 'drizzle-orm';
import type { Client, DMChannel, NonThreadGuildBasedChannel } from 'discord.js';
import { db, reactionRoles, tickets, voiceChats } from '~/util/db/drizzle';
import { fetchTicketChannel } from '~/util/tickets/manageTicket';

export default async (_client: Client, channel: DMChannel | NonThreadGuildBasedChannel) => {
  if (channel.isDMBased()) return;
  const where = eq(tickets.channelId, channel.id);
  const ticket = await db.query.tickets.findFirst({ where });
  if (ticket?.voiceId) {
    try { await (await fetchTicketChannel(channel.guild, ticket.voiceId))?.delete(); }
    catch (err) { logger.warn(err); }
  }
  await db.batch([
    db.delete(tickets).where(where),
    db.update(tickets).set({ voiceId: null }).where(eq(tickets.voiceId, channel.id)),
    db.delete(voiceChats).where(eq(voiceChats.channelId, channel.id)),
    db.delete(reactionRoles).where(eq(reactionRoles.channelId, channel.id)),
  ]);
};
