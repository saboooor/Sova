import { auditChannel } from '~/util/guild/channels';
import { Client, EmbedBuilder, GuildMember } from 'discord.js';

export default async (_client: Client, oldMember: GuildMember, newMember: GuildMember) => {
  // Check if the deaf state actually changed
  if (oldMember.displayName == newMember.displayName) return;

  const logchannel = await auditChannel(oldMember.guild, 'membernameupdate', 'member');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: newMember.user?.username ?? 'Unknown User', iconURL: newMember.user?.avatarURL() ?? undefined })
    .setTitle('↻ Member name updated')
    .setFields([
      { name: 'Before', value: oldMember.displayName },
      { name: 'After', value: newMember.displayName },
    ]);

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};