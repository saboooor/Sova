import { eq } from 'drizzle-orm';
import { db, settings } from '~/util/db/drizzle';

type GuildSettings = typeof settings.$inferSelect;
const configCache = new Map<string, { expires: number; config: Promise<GuildSettings | undefined> }>();

export function getGuildSettings(guildId: string, { fresh = false } = {}) {
  const cached = configCache.get(guildId);
  // Dashboard writes happen in a separate process. Refresh before changing
  // access, deleting content or choosing where to send a message.
  if (!fresh && cached && cached.expires > Date.now()) return cached.config;

  // A Drizzle query executes again on every await, including the rejection handler.
  const config = db.query.settings.findFirst({ where: eq(settings.Id, guildId) }).execute();
  configCache.set(guildId, { expires: Date.now() + 30_000, config });
  void config.catch(() => {
    if (configCache.get(guildId)?.config === config) configCache.delete(guildId);
  });
  return config;
}

export async function ensureGuildSettings(guildId: string) {
  const result = await db.insert(settings).values({ Id: guildId }).onConflictDoNothing();
  if (result.rowsAffected) clearGuildSettings(guildId);
}

export function clearGuildSettings(guildId: string) {
  configCache.delete(guildId);
}
