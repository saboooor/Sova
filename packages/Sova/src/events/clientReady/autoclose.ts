import { eq } from 'drizzle-orm';
import { schedule } from 'node-cron';
import type { Client } from 'discord.js';
import { db, tickets } from '~/util/db/drizzle';
import { getGuildSettings } from '~/util/guild/settings';
import manageTicket from '~/util/tickets/manageTicket';

export default function autoCloseTickets(client: Client<true>) {
  schedule('0 0 * * *', async () => {
    const open = await db.query.tickets.findMany({ where: eq(tickets.closed, false) });
    for (const ticket of open) {
      const guild = client.guilds.cache.get(ticket.guildId);
      const channel = guild?.channels.cache.get(ticket.channelId);
      const bot = guild?.members.me;
      if (!guild?.available || !channel?.isTextBased() || !bot) continue;
      try {
        const config = (await getGuildSettings(guild.id, { fresh: true }))?.Tickets;
        if (!config?.autoClose) continue;
        const recent = (await channel.messages.fetch({ limit: 1 })).first();
        if ((recent?.createdTimestamp ?? channel.createdTimestamp ?? Date.now()) > Date.now() - 86_400_000) continue;
        await manageTicket(bot, channel, 'close', undefined, 'No activity for at least 24 hours.');
      }
      catch (err) { logger.warn(err); }
    }
  }, { noOverlap: true });
}
