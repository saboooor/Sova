import { auditChannel } from '~/util/guild/channels';
import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, Client, VoiceChannel, TextChannel, type GuildBasedChannel, type DMChannel } from 'discord.js';

export default async (_client: Client, oldChannel: GuildBasedChannel | DMChannel, newChannel: GuildBasedChannel | DMChannel) => {
  if (oldChannel.isDMBased() || newChannel.isDMBased()) return;
  const logchannel = await auditChannel(oldChannel.guild, 'channelupdate', 'channel');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: `# ${newChannel.name}` })
    .setTitle('↻ Channel Updated');

  // Generic Channel Properties
  if (oldChannel.name != newChannel.name) logEmbed.addFields([{ name: 'Name', value: `**Old:**\n${oldChannel.name}\n**New:**\n${newChannel.name}`, inline: true }]);
  if (oldChannel.parent?.id != newChannel.parent?.id) logEmbed.addFields([{ name: 'Category', value: `**Old:**\n${oldChannel.parent?.name ?? 'None'}\n**New:**\n${newChannel.parent?.name ?? 'None'}`, inline: true }]);
  if (oldChannel.type != newChannel.type) logEmbed.addFields([{ name: 'Type', value: `${ChannelType[oldChannel.type]} → ${ChannelType[newChannel.type]}`, inline: true }]);

  // Text Channel Properties
  if (oldChannel instanceof TextChannel && newChannel instanceof TextChannel) {
    if (oldChannel.topic != newChannel.topic) logEmbed.addFields([{ name: 'Topic', value: `**Old:**\n${oldChannel.topic?.slice(0, 490) || 'None'}\n**New:**\n${newChannel.topic?.slice(0, 490) || 'None'}`, inline: true }]);
  }

  // Voice Channel Properties
  if (oldChannel instanceof VoiceChannel && newChannel instanceof VoiceChannel) {
    if (oldChannel.bitrate != newChannel.bitrate) logEmbed.addFields([{ name: 'Bitrate', value: `${oldChannel.bitrate / 1000}kbps → ${newChannel.bitrate / 1000}kbps`, inline: true }]);
    if (oldChannel.userLimit != newChannel.userLimit) logEmbed.addFields([{ name: 'User Limit', value: `${oldChannel.userLimit} → ${newChannel.userLimit}`, inline: true }]);
    if (oldChannel.rtcRegion != newChannel.rtcRegion) logEmbed.addFields([{ name: 'Region', value: `${oldChannel.rtcRegion ?? 'auto'} → ${newChannel.rtcRegion ?? 'auto'}`, inline: true }]);
  }

  // Not Thread Channel Properties
  if ('nsfw' in oldChannel && 'nsfw' in newChannel) {
    if (oldChannel.nsfw != newChannel.nsfw) logEmbed.addFields([{ name: 'NSFW', value: `${newChannel.nsfw}`, inline: true }]);
  }

  // Thread Channel Properties
  if (oldChannel.isThread() && newChannel.isThread()) {
    if (oldChannel.archived != newChannel.archived) logEmbed.addFields([{ name: 'Archived', value: `${oldChannel.archived} → ${newChannel.archived}`, inline: true }]);
    if (oldChannel.autoArchiveDuration != newChannel.autoArchiveDuration) logEmbed.addFields([{ name: 'Auto-Archive Duration', value: `${oldChannel.autoArchiveDuration ?? 'None'} → ${newChannel.autoArchiveDuration ?? 'None'} minutes`, inline: true }]);
  }

  // If there are changes that aren't listed above, don't send a log
  if (!logEmbed.toJSON().fields) return;

  // Create button to go to channel
  const row = new ActionRowBuilder<ButtonBuilder>()
    .addComponents([
      new ButtonBuilder()
        .setURL(newChannel.url)
        .setLabel('Go to channel')
        .setStyle(ButtonStyle.Link),
    ]);

  // Send log
  await logchannel.send({ embeds: [logEmbed], components: [row] }).catch(err => logger.error(err));
};