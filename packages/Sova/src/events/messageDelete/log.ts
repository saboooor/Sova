import { auditChannel } from '~/util/guild/channels';
import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, Message, type PartialMessage } from 'discord.js';

export default async (_client: Client, message: Message | PartialMessage) => {
  // Check if the message was sent by a bot
  if (!message.inGuild() || message.author?.bot) return;

  const logchannel = await auditChannel(message.guild, 'messagedelete', 'message');
  if (!logchannel) return;

  // Convert createdTimestamp into seconds
  const createdTimestamp = Math.round(message.createdTimestamp / 1000);

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: message.author?.username ?? 'Unknown User', iconURL: message.author?.avatarURL() ?? undefined })
    .setTitle('✖ Message deleted')
    .setFields([
      { name: 'Channel', value: `${message.channel}`, inline: true },
      { name: 'Sent at', value: `<t:${createdTimestamp}>\n<t:${createdTimestamp}:R>`, inline: true },
    ]);

  // Set the embeds list
  const embeds = [logEmbed];

  // Add content if there is any
  if (message.content) logEmbed.addFields([{ name: 'Content', value: message.content.slice(0, 1024) }]);

  // Add attachments
  if (message.attachments.size) {
    const images = message.attachments.filter(a => a.contentType?.split('/')[0] == 'image');
    const files = message.attachments.filter(a => a.contentType?.split('/')[0] != 'image');
    if (images.size) {
      logEmbed.addFields([{ name: 'Images', value: `${images.size}` }]);
      logEmbed.setImage(images.first()?.url ?? null);
      images.delete(images.first()!.id);
      if (images.size) {
        images.forEach(img => {
          const imgEmbed = new EmbedBuilder()
            .setColor(0x2f3136)
            .setImage(img.url);
          embeds.push(imgEmbed);
        });
      }
    }
    if (files.size) logEmbed.addFields([{ name: 'Files', value: files.map(f => `**${f.name}**\n${f.url}`).join('\n').slice(0, 1024) }]);
  }

  // Add embeds if there is any
  if (message.embeds.length) {
    const embedBuilders = message.embeds.map(e => new EmbedBuilder(e.toJSON()));
    embeds.push(...embedBuilders);
    logEmbed.addFields([{ name: 'Embeds', value: `${message.embeds.length} Below`, inline: true }]);
  }

  // Create abovemessage button if above message is found
  const components = [];
  const aboveMessages = await message.channel.messages.fetch({ before: message.id, limit: 1 }).catch(() => { return null; });
  if (aboveMessages && aboveMessages.first()) {
    const aboveMessage = aboveMessages.first()!;
    components.push(
      new ActionRowBuilder<ButtonBuilder>()
        .addComponents([
          new ButtonBuilder()
            .setURL(aboveMessage.url)
            .setLabel('Go to above message')
            .setStyle(ButtonStyle.Link),
        ]),
    );
  }

  await logchannel.send({ embeds: [logEmbed], components });
  for (const embed of embeds.slice(1)) await logchannel.send({ embeds: [embed] }).catch(err => logger.warn(err));
};