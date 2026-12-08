import { auditChannel } from '~/util/guild/channels';
import { EmbedBuilder, Client, Role } from 'discord.js';

export default async (_client: Client, role: Role) => {
  const logchannel = await auditChannel(role.guild, 'roledelete', 'role');
  if (!logchannel) return;

  // Create log embed
  const logEmbed = new EmbedBuilder()
    .setColor(0x2f3136)
    .setAuthor({ name: `@ ${role.name}` })
    .setTitle('✖ Role deleted');

  // Send log
  await logchannel.send({ embeds: [logEmbed] }).catch(err => logger.error(err));
};