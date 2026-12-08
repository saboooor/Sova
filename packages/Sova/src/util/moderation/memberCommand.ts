import { PermissionFlagsBits } from 'discord.js';
import ms, { type StringValue } from 'ms';
import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import { db, temporaryBans } from '~/util/db/drizzle';
import { ensureGuildSettings } from '~/util/guild/settings';
import runSerially from '~/util/guild/runSerially';
import { banKey, clearTemporaryBan, moderationLog } from './bans';

export default function memberCommand(action: 'ban' | 'kick'): Command<'cached'> {
  const isBan = action === 'ban';
  const permission = isBan ? 'BanMembers' : 'KickMembers';

  return {
    description: `${isBan ? 'Ban' : 'Kick'} someone from this server`,
    defer: true,
    flags: ['Ephemeral'],
    botPerms: [permission],
    cmd: cmd => {
      const builder = guildOnly(cmd, PermissionFlagsBits[permission])
        .addUserOption(option => option.setName('user').setDescription('The member to moderate').setRequired(true))
        .addStringOption(option => option.setName('reason').setDescription('The reason for this action').setMaxLength(400))
        .addBooleanOption(option => option.setName('silent').setDescription('Skip the direct message to the member'));
      if (isBan) builder.addStringOption(option => option.setName('time').setDescription('Temporary ban duration, such as 2h or 7d').setMaxLength(40));
      return builder;
    },
    async execute(interaction) {
      const { guild, member: moderator, options } = interaction;
      if (!moderator.permissions.has(permission)) {
        await interaction.editReply(`You need the ${permission} permission.`);
        return;
      }

      const user = options.getUser('user', true);
      const member = await guild.members.fetch(user.id).catch(() => null);
      if (!member || member.id === moderator.id || member.id === guild.ownerId
        || (moderator.id !== guild.ownerId && moderator.roles.highest.comparePositionTo(member.roles.highest) <= 0)
        || !(isBan ? member.bannable : member.kickable)) {
        await interaction.editReply('That member is unavailable or is above you or the bot in the role hierarchy.');
        return;
      }

      const time = isBan ? options.getString('time') : null;
      const duration = time ? ms(time as StringValue) : undefined;
      if (time && (!duration || duration < 1000 || duration > 365 * 24 * 60 * 60 * 1000)) {
        await interaction.editReply('Enter a ban duration between one second and one year.');
        return;
      }

      const reason = options.getString('reason');
      const auditReason = `${moderator.user.username} (${moderator.id})${reason ? `: ${reason}` : ''}`;
      if (isBan) {
        await runSerially(banKey(guild.id, user.id), async () => {
          if (duration) {
            await ensureGuildSettings(guild.id);
            const createdAt = new Date();
            const expiresAt = new Date(createdAt.getTime() + duration);
            await db.insert(temporaryBans).values({ guildId: guild.id, userId: user.id, expiresAt, createdAt }).onConflictDoUpdate({
              target: [temporaryBans.guildId, temporaryBans.userId],
              set: { expiresAt, createdAt },
            });
          }
          try {
            await member.ban({ reason: auditReason });
          }
          catch (err) {
            if (duration) await clearTemporaryBan(guild.id, user.id);
            throw err;
          }
          if (!duration) await clearTemporaryBan(guild.id, user.id);
        });
      }
      else {
        await member.kick(auditReason);
      }

      const actionText = isBan ? 'banned' : 'kicked';
      const details = `${time ? ` for ${time}` : ''}.${reason ? `\n**Reason:** ${reason}` : ''}`;
      let notice = '';
      if (!options.getBoolean('silent')) {
        await user.send(`You were ${actionText} from **${guild.name}**${details}`).catch(err => {
          logger.warn(err);
          notice = '\nThe member could not be notified by DM.';
        });
      }

      await interaction.editReply({ content: `**${user.username}** was ${actionText}${details}${notice}`, allowedMentions: { parse: [] } });
      await moderationLog(guild, `${moderator} ${actionText} ${user}${details}`);
    },
  };
}
