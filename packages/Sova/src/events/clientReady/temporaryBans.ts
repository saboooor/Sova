import { and, eq, lte } from 'drizzle-orm';
import { schedule } from 'node-cron';
import type { Client } from 'discord.js';
import { db, temporaryBans } from '~/util/db/drizzle';
import runSerially from '~/util/guild/runSerially';
import { banKey, clearTemporaryBan, isUnknownBan, moderationLog } from '~/util/moderation/bans';

export default function temporaryBanSchedule(client: Client<true>) {
  schedule('* * * * *', async () => {
    const due = await db.query.temporaryBans.findMany({ where: lte(temporaryBans.expiresAt, new Date()) });
    for (const { guildId, userId } of due) {
      const guild = client.guilds.cache.get(guildId);
      if (!guild?.available) continue;
      await runSerially(banKey(guildId, userId), async () => {
        const ban = await db.query.temporaryBans.findFirst({
          where: and(eq(temporaryBans.guildId, guildId), eq(temporaryBans.userId, userId), lte(temporaryBans.expiresAt, new Date())),
        });
        if (!ban) return;

        const user = await guild.bans.remove(userId, 'Temporary ban expired').catch(err => {
          if (!isUnknownBan(err)) throw err;
          return null;
        });
        await clearTemporaryBan(guildId, userId);
        if (!user) return;
        await user.send(`Your temporary ban from **${guild.name}** expired.`).catch(err => logger.warn(err));
        await moderationLog(guild, `Temporary ban expired for ${user}.`);
      }).catch(err => logger.warn(err));
    }
  }, { noOverlap: true });
}
