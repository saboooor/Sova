import { MessageFlags, type GuildMember, type PartialGuildMember } from 'discord.js';
import { textChannel } from './channels';
import { getGuildSettings } from './settings';

export default async function memberMessage(member: GuildMember | PartialGuildMember, event: 'join' | 'leave') {
  const config = (await getGuildSettings(member.guild.id, { fresh: true }))?.LeaveJoinMessage?.[event];
  if (!config?.message || !config.message.components.length) return;
  const channel = config.channelId ? textChannel(member.guild, config.channelId) : member.guild.systemChannel;
  if (!channel) return;

  const replace = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(replace);
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, key === 'content' ? replace(entry) : typeof entry === 'object' ? replace(entry) : entry]));
    }
    if (typeof value !== 'string') return value;
    return value.replaceAll('{USER MENTION}', `<@${member.id}>`).replaceAll('{USER TAG}', () => member.user.username ?? member.id);
  };
  await channel.send({
    components: replace(config.message.components) as typeof config.message.components,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { users: [member.id], parse: [] },
  });
}
