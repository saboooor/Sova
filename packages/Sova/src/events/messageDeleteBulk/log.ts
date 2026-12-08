import { auditChannel } from '~/util/guild/channels';
import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, Collection, Message, TextChannel } from 'discord.js';

export default async (_client: Client, messages: Collection<string, Message<true>>, channel: TextChannel) => {
  if (!messages.size) return;
  const logchannel = await auditChannel(channel.guild, 'messagedeletebulk', 'message');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setTitle(`✖ ${messages.size} Messages bulk-deleted`)
    .setFields([{ name: 'Channel', value: `${channel}` }]);

  // Create abovemessage button if above message is found
  const components = [];
  const aboveMessages = await channel.messages.fetch({ before: messages.first()!.id, limit: 1 }).catch(() => { return null; });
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

  // Send log
  await logchannel.send({ embeds: [logEmbed], components }).catch(err => logger.error(err));
};