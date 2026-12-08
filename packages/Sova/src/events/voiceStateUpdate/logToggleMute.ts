import { auditChannel } from '~/util/guild/channels';
import { Client, EmbedBuilder, VoiceState } from 'discord.js';

export default async (_client: Client, oldState: VoiceState, newState: VoiceState) => {
  // Check if the mute state actually changed
  if (oldState.selfMute == newState.selfMute && oldState.serverMute == newState.serverMute) return;

  const logchannel = await auditChannel(oldState.guild, 'voicemute', 'voice');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: newState.member?.user.username ?? 'Unknown User', iconURL: newState.member?.user.avatarURL() ?? undefined })
    .setFields([
      { name: 'Member', value: `${newState.member}`, inline: true },
      { name: 'Channel', value: `${newState.channel}`, inline: true },
    ]);

  // Check if the user unmuted or muted and set title accordingly
  if (!oldState.selfMute && newState.selfMute) logEmbed.setTitle('🔇 Member muted');
  else if (oldState.selfMute && !newState.selfMute) logEmbed.setTitle('🔊 Member unmuted');
  else if (!oldState.serverMute && newState.serverMute) logEmbed.setTitle('🔇 Member server-muted');
  else if (oldState.serverMute && !newState.serverMute) logEmbed.setTitle('🔊 Member server-unmuted');
  else return;

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};