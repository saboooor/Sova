import { auditChannel } from '~/util/guild/channels';
import { Client, EmbedBuilder, VoiceState } from 'discord.js';

export default async (_client: Client, oldState: VoiceState, newState: VoiceState) => {
  // Check if the deaf state actually changed
  if (oldState.selfDeaf == newState.selfDeaf && oldState.serverDeaf == newState.serverDeaf) return;

  const logchannel = await auditChannel(oldState.guild, 'voicedeafen', 'voice');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: newState.member?.user.username ?? 'Unknown User', iconURL: newState.member?.user.avatarURL() ?? undefined })
    .setFields([
      { name: 'Member', value: `${newState.member}`, inline: true },
      { name: 'Channel', value: `${newState.channel}`, inline: true },
    ]);

  // Check if the user undeafened or deafened and set title accordingly
  if (!oldState.selfDeaf && newState.selfDeaf) logEmbed.setTitle('🔇 Member deafened');
  else if (oldState.selfDeaf && !newState.selfDeaf) logEmbed.setTitle('🔊 Member undeafened');
  else if (!oldState.serverDeaf && newState.serverDeaf) logEmbed.setTitle('🔇 Member server-deafened');
  else if (oldState.serverDeaf && !newState.serverDeaf) logEmbed.setTitle('🔊 Member server-undeafened');
  else return;

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};