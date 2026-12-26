import { and, eq } from 'drizzle-orm';
import type { MessageReaction, PartialMessageReaction, PartialUser, User } from 'discord.js';
import { db, reactionRoles } from '~/util/db/drizzle';
import runSerially from './runSerially';

export function reactionRoleKey(messageId: string, emoji: string) {
  return and(eq(reactionRoles.messageId, messageId), eq(reactionRoles.emoji, emoji));
}

export async function handleReactionRole(
  reaction: MessageReaction | PartialMessageReaction,
  user: User | PartialUser,
  added: boolean,
) {
  const { guild, channelId, id: messageId } = reaction.message;
  const emoji = reaction.emoji.id ?? reaction.emoji.name;
  if (user.bot || !guild || !emoji) return;

  // Queue before the first lookup so a quick removal cannot overtake an add.
  // Different messages and emojis can also grant the same member the same role.
  await runSerially(`reactionrole:${guild.id}:${user.id}`, async () => {
    const rule = await db.query.reactionRoles.findFirst({ where: reactionRoleKey(messageId, emoji) });
    if (!rule || rule.guildId !== guild.id || rule.channelId !== channelId || (!added && rule.toggle)) return;
    const role = guild.roles.cache.get(rule.roleId);
    if (!role?.editable || role.id === guild.id) return;

    const member = await guild.members.fetch({ user: user.id, force: rule.toggle }).catch(() => null);
    if (!member || member.user.bot) return;
    const grant = added && (!rule.toggle || !member.roles.cache.has(role.id));
    if (rule.toggle) {
      // Remove the reaction first so a missing Manage Messages permission cannot strand the toggle.
      await reaction.users.remove(user.id);
    }
    if (grant) await member.roles.add(role, 'Reaction role');
    else await member.roles.remove(role, 'Reaction role');
    if (rule.silent || !reaction.message.channel.isSendable()) return;
    const notice = await reaction.message.channel.send({
      content: `${grant ? 'Added' : 'Removed'} **${role.name}** ${grant ? 'for' : 'from'} ${member}.`,
      allowedMentions: { parse: [] },
    });
    setTimeout(() => void notice.delete().catch(err => logger.warn(err)), 5000);
  });
}
