import { auditChannel } from '~/util/guild/channels';
import { Client, EmbedBuilder, GuildMember } from 'discord.js';

export default async (_client: Client, member: GuildMember) => {
  const logchannel = await auditChannel(member.guild, 'memberjoin', 'member');
  if (!logchannel) return;

  // Convert createdTimestamp into seconds
  const createdTimestamp = Math.round(member.user.createdTimestamp / 1000);

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: member.user?.username ?? 'Unknown User', iconURL: member.user?.avatarURL() ?? undefined })
    .setTitle('↪ Member joined')
    .setFields([
      { name: 'User', value: `${member}`, inline: true },
      { name: 'Created Account at', value: `<t:${createdTimestamp}>\n<t:${createdTimestamp}:R>`, inline: true },
    ]);

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};