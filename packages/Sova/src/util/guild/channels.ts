import { ChannelType, type Guild } from 'discord.js';
import { getGuildSettings } from './settings';

export function textChannel(guild: Guild, id?: string | null) {
  const channel = id ? guild.channels.cache.get(id) : undefined;
  if (channel?.isTextBased() && channel.isSendable()) return channel;
}

export function categoryId(guild: Guild, id?: string) {
  return id && guild.channels.cache.get(id)?.type === ChannelType.GuildCategory ? id : undefined;
}

export async function logChannel(guild: Guild) {
  return textChannel(guild, (await getGuildSettings(guild.id, { fresh: true }))?.LogChannelId);
}

export async function auditChannel(guild: Guild, event: string, category: string) {
  const logs = (await getGuildSettings(guild.id, { fresh: true }))?.AuditLogs;
  return textChannel(guild, logs?.[event] ?? logs?.[category] ?? logs?.all);
}
