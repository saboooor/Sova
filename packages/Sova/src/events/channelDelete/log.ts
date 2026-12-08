import { auditChannel } from '~/util/guild/channels';
import { Client, EmbedBuilder, DMChannel, GuildChannel, TextChannel } from 'discord.js';

export default async (_client: Client, channel: DMChannel | GuildChannel) => {
  if (channel.isDMBased()) return;
  const logchannel = await auditChannel(channel.guild, 'channeldelete', 'channel');
  if (!logchannel) return;

  // Convert createdTimestamp into seconds
  const createdTimestamp = Math.round(channel.createdTimestamp / 1000);

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: `# ${channel.name}` })
    .setTitle('✖ Channel deleted')
    .setFields([{ name: 'Created at', value: `<t:${createdTimestamp}>\n<t:${createdTimestamp}:R>`, inline: true }]);

  // Add category and topic if applicable
  if (channel.parent) logEmbed.addFields([{ name: 'Category', value: `${channel.parent}`, inline: true }]);
  if (channel instanceof TextChannel && channel.topic) logEmbed.addFields([{ name: 'Topic', value: channel.topic.slice(0, 1024), inline: true }]);

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};