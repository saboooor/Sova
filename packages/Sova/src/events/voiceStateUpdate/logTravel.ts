import { EmbedBuilder, type Client, type VoiceState } from 'discord.js';
import { auditChannel } from '~/util/guild/channels';

export default async (_client: Client, before: VoiceState, after: VoiceState) => {
  if (before.channelId === after.channelId) return;
  const action = !before.channelId ? 'join' : !after.channelId ? 'leave' : 'move';
  const channel = await auditChannel(after.guild, `voice${action}`, 'voice');
  if (!channel) return;

  const embed = new EmbedBuilder().setTitle({
    join: 'Member joined a voice channel',
    leave: 'Member left a voice channel',
    move: 'Member moved voice channels',
  }[action])
    .setDescription(`<@${after.id}>\n${[before.channel, after.channel].filter(Boolean).join(' → ')}`)
    .setTimestamp();
  await channel.send({ embeds: [embed] });
};
