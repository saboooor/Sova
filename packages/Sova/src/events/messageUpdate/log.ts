import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, Message, type PartialMessage } from 'discord.js';
import getDiff from '~/util/messages/getDiff';
import { auditChannel } from '~/util/guild/channels';

export default async (_client: Client, oldMessage: Message | PartialMessage, newMessage: Message | PartialMessage) => {
  if (!newMessage.inGuild()) return;
  // Check if the message was sent by a bot or the content wasn't updated
  if ((newMessage.author && newMessage.author.bot) || oldMessage.content == newMessage.content) return;

  const logchannel = await auditChannel(newMessage.guild, 'messageupdate', 'message');
  if (!logchannel) return;

  // Convert createdTimestamp into seconds
  const createdTimestamp = Math.round(newMessage.createdTimestamp / 1000);

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: newMessage.author?.username ?? 'Unknown User', iconURL: newMessage.author?.avatarURL() ?? undefined })
    .setTitle('↻ Message edited')
    .setFields([
      { name: 'Channel', value: `${newMessage.channel}`, inline: true },
      { name: 'Sent at', value: `<t:${createdTimestamp}>\n<t:${createdTimestamp}:R>`, inline: true },
      { name: 'Before', value: `${oldMessage.content?.slice(0, 1024) || 'None'}` },
    ]);

  // Get diff and if it generated successfully, add it to embed
  const diff = oldMessage.content && newMessage.content ? getDiff(oldMessage.content, newMessage.content) : null;
  if (diff && diff.length < 1024) logEmbed.addFields([{ name: 'Difference', value: diff }]);
  else logEmbed.addFields([{ name: 'After', value: `${newMessage.content?.slice(0, 1024) || 'None'}` }]);

  // Create abovemessage button if above message is found
  const row = new ActionRowBuilder<ButtonBuilder>()
    .addComponents([
      new ButtonBuilder()
        .setURL(newMessage.url)
        .setLabel('Go to message')
        .setStyle(ButtonStyle.Link),
    ]);

  // Send log
  await logchannel.send({ embeds: [logEmbed], components: [row] }).catch(err => logger.error(err));
};