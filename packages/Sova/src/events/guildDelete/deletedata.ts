import { eq } from 'drizzle-orm';
import type { Client, Guild } from 'discord.js';
import { db, settings } from '~/util/db/drizzle';
import { clearGuildSettings } from '~/util/guild/settings';

export default async (_client: Client, guild: Guild) => {
  await db.delete(settings).where(eq(settings.Id, guild.id));
  clearGuildSettings(guild.id);
};
