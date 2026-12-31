import { ChannelType, DiscordAPIError, EmbedBuilder, OverwriteType, PermissionFlagsBits, RESTJSONErrorCodes, type GuildMember, type OverwriteResolvable } from 'discord.js';
import { and, eq, sql } from 'drizzle-orm';
import { db, ticketCounters, tickets } from '~/util/db/drizzle';
import { categoryId } from '~/util/guild/channels';
import runSerially from '~/util/guild/runSerially';
import { ensureGuildSettings, getGuildSettings } from '~/util/guild/settings';
import { sendTicketPanel, transcriptNotice } from './panels';

export function ticketKey(guildId: string, openerId: string) {
  return `ticket:${guildId}:${openerId}`;
}

export function openTicketsFor(guildId: string, openerId: string) {
  return and(eq(tickets.guildId, guildId), eq(tickets.openerId, openerId), eq(tickets.closed, false));
}

export function ticketPermissions(member: GuildMember, userIds: string[], roleId?: string, voice = false) {
  const guild = member.guild;
  const access = voice ? [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] : [
    PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory,
  ];
  const overwrites: OverwriteResolvable[] = [{ id: guild.id, type: OverwriteType.Role, deny: access }];
  for (const id of new Set([guild.client.user.id, ...userIds])) {
    overwrites.push({ id, type: OverwriteType.Member, allow: access });
  }
  if (roleId && roleId !== guild.id && guild.roles.cache.has(roleId)) {
    overwrites.push({ id: roleId, type: OverwriteType.Role, allow: access });
  }
  return overwrites;
}

export default async function openTicket(member: GuildMember, description?: string) {
  const { guild } = member;
  return runSerially(ticketKey(guild.id, member.id), async () => {
    const config = (await getGuildSettings(guild.id, { fresh: true }))?.Tickets;
    if (config?.enabled === false) return 'Tickets are disabled in this server.';
    if (!guild.members.me?.permissions.has(['ManageChannels', 'ManageRoles'])) {
      return 'I need Manage Channels and Manage Roles to open a private ticket.';
    }

    const existing = await db.query.tickets.findFirst({ where: openTicketsFor(guild.id, member.id) });
    if (existing) {
      const channel = await guild.channels.fetch(existing.channelId).catch(err => {
        if (err instanceof DiscordAPIError && err.code === RESTJSONErrorCodes.UnknownChannel) return null;
        throw err;
      });
      if (channel) return `You already have an open ticket at ${channel}.`;
      await db.delete(tickets).where(eq(tickets.channelId, existing.channelId));
    }

    await ensureGuildSettings(guild.id);
    let label = member.user.username.toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, '-');
    if (config?.numbered !== false) {
      const [counter] = await db.insert(ticketCounters).values({ guildId: guild.id, count: 1 }).onConflictDoUpdate({
        target: ticketCounters.guildId,
        set: { count: sql`${ticketCounters.count} + 1` },
      }).returning({ count: ticketCounters.count });
      label = String(counter!.count);
    }

    const embed = new EmbedBuilder().setTitle('Ticket Created')
      .setDescription(`Describe your issue here. ${transcriptNotice(config?.transcriptUploads)}`);
    if (description) embed.addFields({ name: 'Description', value: description });
    const channel = await guild.channels.create({
      name: `ticket-${label || member.id}`,
      type: ChannelType.GuildText,
      parent: categoryId(guild, config?.categoryId),
      topic: `Ticket opened by ${member.user.username} (${member.id})`,
      permissionOverwrites: ticketPermissions(member, [member.id], config?.roleId),
    });
    try {
      await db.insert(tickets).values({ guildId: guild.id, channelId: channel.id, openerId: member.id, users: [member.id] });
    }
    catch (err) {
      await channel.delete().then(() => db.delete(tickets).where(eq(tickets.channelId, channel.id))).catch(err => logger.warn(err));
      throw err;
    }

    // Once registered, the channel may already contain messages from the opener.
    const mention = config?.mention;
    const panel = await sendTicketPanel(channel, embed, ['close_ticket', 'voiceticket_create'], config?.mode, {
      userId: member.id,
      mention: mention && (mention === 'everyone' || mention === 'here' || guild.roles.cache.has(mention)) ? mention : undefined,
    });
    if (!panel) {
      return `Your ticket is ready at ${channel}. I couldn't set up the controls. Check that your description appeared and use /close to close the ticket.`;
    }
    return `Your ticket is ready at ${channel}.`;
  });
}
