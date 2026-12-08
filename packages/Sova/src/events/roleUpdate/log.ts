import { auditChannel } from '~/util/guild/channels';
import { EmbedBuilder, Client, Role } from 'discord.js';

export default async (_client: Client, oldRole: Role, newRole: Role) => {
  const logchannel = await auditChannel(oldRole.guild, 'roleupdate', 'role');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(newRole.color)
    .setAuthor({ name: `@ ${newRole.name}` })
    .setTitle('↻ Role Updated');

  if (oldRole.name != newRole.name) logEmbed.addFields([{ name: 'Name', value: `**Old:**\n${oldRole.name}\n**New:**\n${newRole.name}`, inline: true }]);
  if (oldRole.hexColor != newRole.hexColor) logEmbed.addFields([{ name: 'Color', value: `**Old:**\n${oldRole.hexColor}\n**New:**\n${newRole.hexColor}`, inline: true }]);

  // If there are changes that aren't listed above, don't send a log
  if (!logEmbed.toJSON().fields) return;

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};