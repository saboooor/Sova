import { auditChannel } from '~/util/guild/channels';
import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, GuildChannel, TextChannel } from 'discord.js';

export default async (_client: Client, channel: GuildChannel) => {
  const logchannel = await auditChannel(channel.guild, 'channelcreate', 'channel');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: `# ${channel.name}` })
    .setTitle('✓ Channel created');

  // Add category and topic if applicable
  if (channel.parent) logEmbed.addFields([{ name: 'Category', value: `${channel.parent}`, inline: true }]);
  if (channel instanceof TextChannel && channel.topic) logEmbed.addFields([{ name: 'Topic', value: channel.topic.slice(0, 1024), inline: true }]);

  // Create button to go to channel
  const row = new ActionRowBuilder<ButtonBuilder>()
    .addComponents([
      new ButtonBuilder()
        .setURL(channel.url)
        .setLabel('Go to channel')
        .setStyle(ButtonStyle.Link),
    ]);

  // Send log
  await logchannel.send({ embeds: [logEmbed], components: [row] }).catch(err => logger.error(err));
};