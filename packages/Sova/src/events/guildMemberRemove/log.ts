import { auditChannel } from '~/util/guild/channels';
import { EmbedBuilder, Client, GuildMember } from 'discord.js';

export default async (_client: Client, member: GuildMember) => {
  const logchannel = await auditChannel(member.guild, 'memberleave', 'member');
  if (!logchannel) return;

  // Convert createdTimestamp into seconds
  const createdTimestamp = Math.round(member.user.createdTimestamp / 1000);

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: member.user?.username ?? 'Unknown User', iconURL: member.user?.avatarURL() ?? undefined })
    .setTitle('↩ Member left')
    .setFields([
      { name: 'User', value: `${member}`, inline: true },
      { name: 'Created Account at', value: `<t:${createdTimestamp}>\n<t:${createdTimestamp}:R>`, inline: true },
    ]);

  // Add joined server at if exists
  if (member.joinedTimestamp) logEmbed.addFields([{ name: 'Joined Server at', value: `<t:${Math.round(member.joinedTimestamp / 1000)}>\n<t:${Math.round(member.joinedTimestamp / 1000)}:R>`, inline: true }]);

  // Sort roles by position
  const roles = Array.from(member.roles.cache).sort(function(a, b) {
    if (b[1].rawPosition < a[1].rawPosition) return -1;
    if (b[1].rawPosition > a[1].rawPosition) return 1;
    return 0;
  });
  let roleslist = roles.map(role => { return `${role[1]}`; });

  // Add roles if exists
  if (roles.length > 50) roleslist = ['Too many roles to list'];
  if (roles.length) logEmbed.addFields([{ name: 'Roles', value: roleslist.join(', ') }]);

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};