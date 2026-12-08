import { auditChannel } from '~/util/guild/channels';
import { Client, EmbedBuilder, GuildMember } from 'discord.js';

export default async (_client: Client, oldMember: GuildMember, newMember: GuildMember) => {
  // Check if the deaf state actually changed
  if (oldMember.roles.cache.size == newMember.roles.cache.size) return;

  const logchannel = await auditChannel(oldMember.guild, 'memberrolesupdate', 'member');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: newMember.user?.username ?? 'Unknown User', iconURL: newMember.user?.avatarURL() ?? undefined })
    .setTitle(oldMember.roles.cache.size < newMember.roles.cache.size ? '↪ Role(s) added to member' : '↩ Role(s) removed from member');

  // Sort roles by position
  const oldRoles = Array.from(oldMember.roles.cache).sort(function(a, b) {
    if (b[1].rawPosition < a[1].rawPosition) return -1;
    if (b[1].rawPosition > a[1].rawPosition) return 1;
    return 0;
  });

  // Sort roles by position
  const newRoles = Array.from(newMember.roles.cache).sort(function(a, b) {
    if (b[1].rawPosition < a[1].rawPosition) return -1;
    if (b[1].rawPosition > a[1].rawPosition) return 1;
    return 0;
  });

  // Get added roles
  const addedRoles = newRoles.filter(role => !oldMember.roles.cache.has(role[0]));
  if (addedRoles.length > 0) logEmbed.addFields([{ name: 'Added Roles', value: addedRoles.map(role => `${role[1]}`).join(', ') }]);

  // Get removed roles
  const removedRoles = oldRoles.filter(role => !newMember.roles.cache.has(role[0]));
  if (removedRoles.length > 0) logEmbed.addFields([{ name: 'Removed Roles', value: removedRoles.map(role => `${role[1]}`).join(', ') }]);

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};