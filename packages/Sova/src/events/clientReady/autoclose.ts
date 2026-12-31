import { eq } from 'drizzle-orm';
import { schedule } from 'node-cron';
import type { Client } from 'discord.js';
import { db, tickets } from '~/util/db/drizzle';
import { getGuildSettings } from '~/util/guild/settings';
import manageTicket from '~/util/tickets/manageTicket';

export default function autoCloseTickets(client: Client<true>) {
  schedule('0 0 * * *', () => closeInactiveTickets(client), { noOverlap: true });
}

export async function closeInactiveTickets(client: Client<true>) {
  const open = await db.query.tickets.findMany({
    columns: { guildId: true, channelId: true, openerId: true },
    where: eq(tickets.closed, false),
  });
  const enabled = new Map<string, boolean>();
  for (const ticket of open) {
    const guild = client.guilds.cache.get(ticket.guildId);
    const channel = guild?.channels.cache.get(ticket.channelId);
    const bot = guild?.members.me;
    if (!guild?.available || !channel?.isTextBased() || !bot) continue;
    try {
      // Skip disabled guilds in one lookup. The final check runs inside the ticket queue.
      if (!enabled.has(guild.id)) {
        const config = await getGuildSettings(guild.id, { fresh: true });
        enabled.set(guild.id, config?.Tickets?.autoClose === true);
      }
      if (enabled.get(guild.id)) await manageTicket(bot, channel, { closeIfInactive: ticket });
    }
    catch (err) { logger.warn(err); }
  }
}
