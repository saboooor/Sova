import { and, eq } from 'drizzle-orm';
import { DiscordAPIError, RESTJSONErrorCodes, type Guild } from 'discord.js';
import { db, temporaryBans } from '~/util/db/drizzle';
import { logChannel } from '~/util/guild/channels';

export function banKey(guildId: string, userId: string) {
  return `ban:${guildId}:${userId}`;
}

export function clearTemporaryBan(guildId: string, userId: string) {
  return db.delete(temporaryBans).where(and(
    eq(temporaryBans.guildId, guildId),
    eq(temporaryBans.userId, userId),
  ));
}

export function isUnknownBan(err: unknown) {
  return err instanceof DiscordAPIError && err.code === RESTJSONErrorCodes.UnknownBan;
}

export async function moderationLog(guild: Guild, content: string) {
  try {
    await (await logChannel(guild))?.send({ content, allowedMentions: { parse: [] } });
  }
  catch (err) { logger.warn(err); }
}
