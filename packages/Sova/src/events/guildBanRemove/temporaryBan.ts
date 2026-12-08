import { and, eq, lt } from 'drizzle-orm';
import type { Client, GuildBan } from 'discord.js';
import { db, temporaryBans } from '~/util/db/drizzle';
import runSerially from '~/util/guild/runSerially';
import { banKey } from '~/util/moderation/bans';

export default async (_client: Client, ban: GuildBan) => {
  const removedAt = new Date();
  await runSerially(banKey(ban.guild.id, ban.user.id), async () => {
    await db.delete(temporaryBans).where(and(
      eq(temporaryBans.guildId, ban.guild.id),
      eq(temporaryBans.userId, ban.user.id),
      lt(temporaryBans.createdAt, removedAt),
    ));
  });
};
