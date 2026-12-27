import { ChannelType, Collection, DiscordAPIError, EmbedBuilder, OverwriteType, RESTJSONErrorCodes, type GuildMember, type GuildTextBasedChannel, type Message } from 'discord.js';
import { eq } from 'drizzle-orm';
import { db, tickets } from '~/util/db/drizzle';
import { categoryId, textChannel } from '~/util/guild/channels';
import runSerially from '~/util/guild/runSerially';
import { getGuildSettings } from '~/util/guild/settings';
import getMessages from '~/util/messages/getMessages';
import getTranscript from '~/util/messages/getTranscript';
import { openTicketsFor, ticketKey, ticketPermissions } from './openTicket';
import { sendTicketPanel } from './panels';

type TicketOperation = 'close' | 'reopen' | 'delete' | 'force-delete' | 'voice' | 'add-user' | 'remove-user';

export async function fetchTicketChannel(guild: GuildMember['guild'], id: string) {
  return guild.channels.fetch(id).catch(err => {
    if (err instanceof DiscordAPIError && err.code === RESTJSONErrorCodes.UnknownChannel) return null;
    throw err;
  });
}

export default async function manageTicket(
  member: GuildMember,
  source: GuildTextBasedChannel | null,
  operation: TicketOperation,
  target?: GuildMember | null,
  closeReason?: string | null,
) {
  const channel = source?.isThread() ? source.parent : source;
  if (channel?.type !== ChannelType.GuildText) return 'Use this action in a ticket channel.';

  const { guild } = member;
  const where = eq(tickets.channelId, channel.id);
  const record = await db.query.tickets.findFirst({ where });
  if (!record || record.guildId !== guild.id) return 'This channel is not a registered ticket.';

  return runSerially(ticketKey(guild.id, record.openerId), async () => {
    const ticket = await db.query.tickets.findFirst({ where });
    if (!ticket) return 'This ticket was deleted.';

    const config = (await getGuildSettings(guild.id, { fresh: true }))?.Tickets;
    const admin = member.permissions.has('Administrator') || member.id === guild.client.user.id;
    const staff = admin || Boolean(config?.roleId && config.roleId !== guild.id && member.roles.cache.has(config.roleId));
    const canManage = staff || ticket.openerId === member.id;

    if (operation === 'delete' || operation === 'force-delete') {
      if (!admin && (operation === 'force-delete' || !staff)) return 'Only ticket staff can delete tickets.';
      if (!ticket.closed && operation === 'delete') return 'Close this ticket before deleting it.';
      if (ticket.voiceId) await (await fetchTicketChannel(guild, ticket.voiceId))?.delete();
      await channel.delete();
      await db.delete(tickets).where(where);
      return 'Ticket deleted.';
    }

    if (!canManage && !(operation === 'voice' && ticket.users.includes(member.id))) {
      return 'Only the ticket opener and ticket staff can manage this ticket.';
    }

    // Access overwrites survive restarts even if a participant is no longer in the member cache.
    const participants = ticket.users.filter(id => guild.members.cache.has(id) || channel.permissionOverwrites.cache.has(id));

    if (operation === 'reopen') {
      if (!ticket.closed) return 'This ticket is already open.';
      if (await db.query.tickets.findFirst({ where: openTicketsFor(guild.id, ticket.openerId) })) {
        return 'The opener already has another open ticket.';
      }
      await channel.edit({
        name: channel.name.replace(/^closed-/, 'ticket-'),
        permissionOverwrites: ticketPermissions(member, participants, config?.roleId),
      });
      await db.update(tickets).set({ closed: false }).where(where);
      await sendTicketPanel(channel, new EmbedBuilder().setTitle('Ticket Created').setDescription(`Reopened by ${member}.`),
        ['close_ticket', 'voiceticket_create'], config?.mode);
      return 'Ticket reopened.';
    }

    if (ticket.closed) return 'This ticket is closed.';
    if (operation === 'close') {
      if (ticket.voiceId) await (await fetchTicketChannel(guild, ticket.voiceId))?.delete();
      const permissions = ticketPermissions(member, [], config?.roleId);
      for (const id of participants) {
        if (id !== guild.client.user.id) permissions.push({ id, type: OverwriteType.Member, deny: ['ViewChannel'] });
      }
      await channel.edit({ name: channel.name.replace(/^ticket-/, 'closed-'), permissionOverwrites: permissions });
      await db.update(tickets).set({ closed: true, voiceId: null }).where(where);
      const embed = new EmbedBuilder().setTitle(`Closed ${channel.name}`).setDescription(`Closed by ${member}.`);
      const reason = closeReason?.trim();
      if (reason) embed.addFields({ name: 'Reason', value: reason.slice(0, 1024) });
      try {
        const chunks = await getMessages<true>(channel, 'infinite');
        const messages = new Collection<string, Message<true>>().concat(...chunks);
        if (messages.size) embed.addFields({ name: 'Transcript', value: await getTranscript(messages) });
      }
      catch (err) {
        logger.warn(err);
        embed.addFields({ name: 'Transcript', value: 'The transcript could not be generated.' });
      }

      await sendTicketPanel(channel, embed, ['reopen_ticket', 'delete_ticket'], config?.mode);
      await Promise.allSettled([
        textChannel(guild, config?.logChannelId)?.send({ embeds: [embed] }),
        ...ticket.users.map(async id => (await guild.client.users.fetch(id)).send({ embeds: [embed] })),
      ]);
      return 'Ticket closed.';
    }

    const voice = ticket.voiceId ? await fetchTicketChannel(guild, ticket.voiceId) : null;
    if (operation === 'voice') {
      if (voice) return `This ticket already has a voice channel at ${voice}.`;
      const newVoice = await guild.channels.create({
        name: `Voice ${channel.name}`.slice(0, 100),
        type: ChannelType.GuildVoice,
        parent: categoryId(guild, config?.categoryId),
        permissionOverwrites: ticketPermissions(member, participants, config?.roleId, true),
      });
      try {
        await db.update(tickets).set({ voiceId: newVoice.id }).where(where);
      }
      catch (err) {
        await newVoice.delete().catch(err => logger.warn(err));
        throw err;
      }
      await channel.send(`Ticket voice channel created at ${newVoice}.`);
      return `Voice channel created at ${newVoice}.`;
    }

    if (!target || target.id === ticket.openerId || target.id === guild.client.user.id) return 'Choose a member other than the ticket opener or bot.';
    const add = operation === 'add-user';
    const included = ticket.users.includes(target.id);
    if (included === add) return add ? 'That member already has access.' : 'That member is not a ticket participant.';
    const users = add ? [...ticket.users, target.id] : ticket.users.filter(id => id !== target.id);
    await channel.permissionOverwrites.edit(target, { ViewChannel: add, SendMessages: add, ReadMessageHistory: add });
    try {
      if (voice?.type === ChannelType.GuildVoice) await voice.permissionOverwrites.edit(target, { ViewChannel: add, Connect: add });
      await db.update(tickets).set({ users }).where(where);
    }
    catch (err) {
      await channel.permissionOverwrites.edit(target, { ViewChannel: included, SendMessages: included, ReadMessageHistory: included }).catch(err => logger.warn(err));
      if (voice?.type === ChannelType.GuildVoice) {
        await voice.permissionOverwrites.edit(target, { ViewChannel: included, Connect: included }).catch(err => logger.warn(err));
      }
      throw err;
    }
    if (!add && voice && target.voice.channelId === voice.id) await target.voice.disconnect().catch(err => logger.warn(err));
    await channel.send({ content: `${member} ${add ? 'added' : 'removed'} ${target}.`, allowedMentions: { parse: [] } });
    return add ? 'Member added to the ticket.' : 'Member removed from the ticket.';
  });
}
