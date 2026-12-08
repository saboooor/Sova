import { eq } from 'drizzle-orm';
import { db, settings } from '~/util/db/drizzle';

type GuildSettings = typeof settings.$inferSelect;
const configCache = new Map<string, { expires: number; config: Promise<GuildSettings | undefined> }>();

export function getGuildSettings(guildId: string) {
  const cached = configCache.get(guildId);
  if (cached && cached.expires > Date.now()) return cached.config;

  const config = db.query.settings.findFirst({ where: eq(settings.Id, guildId) });
  configCache.set(guildId, { expires: Date.now() + 30_000, config });
  void config.catch(() => {
    if (configCache.get(guildId)?.config === config) configCache.delete(guildId);
  });
  return config;
}

export async function ensureGuildSettings(guildId: string) {
  await db.insert(settings).values({ Id: guildId }).onConflictDoNothing();
}

export function clearGuildSettings(guildId: string) {
  configCache.delete(guildId);
}
