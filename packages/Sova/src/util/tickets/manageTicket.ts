import { ChannelType, Collection, DiscordAPIError, EmbedBuilder, OverwriteType, RESTJSONErrorCodes, type GuildMember, type GuildTextBasedChannel, type Message, type TextChannel } from 'discord.js';
import { eq } from 'drizzle-orm';
import { db, tickets } from '~/util/db/drizzle';
import { categoryId, textChannel } from '~/util/guild/channels';
import runSerially from '~/util/guild/runSerially';
import { getGuildSettings } from '~/util/guild/settings';
import getMessages from '~/util/messages/getMessages';
import { buildTranscript, uploadTranscript } from '~/util/messages/getTranscript';
import { openTicketsFor, ticketKey, ticketPermissions } from './openTicket';
import { sendTicketPanel, ticketUploadsEnabled, transcriptNotice } from './panels';

type TicketOperation = 'close' | 'reopen' | 'delete' | 'force-delete' | 'voice' | 'add-user' | 'remove-user'
  | { closeIfInactive: Pick<typeof tickets.$inferSelect, 'guildId' | 'channelId' | 'openerId'> };

async function isInactive(channel: TextChannel, bot: GuildMember) {
  if (!channel.permissionsFor(bot)?.has(['ViewChannel', 'ReadMessageHistory'])) return false;
  const recent = (await channel.messages.fetch({ limit: 1, cache: false })).first();
  if (channel.lastMessageId && recent?.id !== channel.lastMessageId) return false;
  const activity = recent ? recent.createdTimestamp : channel.createdTimestamp;
  return Number.isSafeInteger(activity) && activity > 0 && activity <= Date.now() - 86_400_000;
}

async function fetchChannel(guild: GuildMember['guild'], id: string) {
  return guild.channels.fetch(id).catch(err => {
    if (err instanceof DiscordAPIError && err.code === RESTJSONErrorCodes.UnknownChannel) return null;
    throw err;
  });
}

export async function fetchTicketChannel(guild: GuildMember['guild'], id: string) {
  const channel = await fetchChannel(guild, id);
  // A stale voice ID must never target a text channel or another server.
  return channel?.type === ChannelType.GuildVoice && channel.guildId === guild.id && channel.id === id
    ? channel : null;
}

export function closeTicketOnLeave(bot: GuildMember, openerId: string) {
  // Resolve the open ticket inside the queue. Creation or reopening may still be in flight.
  return queueTicketChange(bot, openerId, async () => {
    const ticket = await db.query.tickets.findFirst({
      columns: { channelId: true },
      where: openTicketsFor(bot.guild.id, openerId),
    });
    if (!ticket) return null;
    const channel = bot.guild.channels.cache.get(ticket.channelId) ?? await fetchChannel(bot.guild, ticket.channelId);
    return channel?.type === ChannelType.GuildText && channel.guildId === bot.guild.id && channel.id === ticket.channelId
      ? channel : null;
  }, 'close', undefined, 'The ticket opener left the server.');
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
  // A daily scan already knows the queue key. Only reload idle candidates from storage.
  const candidate = typeof operation === 'string' ? undefined : operation.closeIfInactive;
  const record = candidate ?? await db.query.tickets.findFirst({
    columns: { channelId: true, guildId: true, openerId: true },
    where: eq(tickets.channelId, channel.id),
  });
  if (!record || record.guildId !== guild.id || record.channelId !== channel.id) return 'This channel is not a registered ticket.';

  return queueTicketChange(member, record.openerId, channel, operation, target, closeReason);
}

function queueTicketChange(
  member: GuildMember,
  openerId: string,
  source: TextChannel | (() => Promise<TextChannel | null>),
  operation: TicketOperation,
  target?: GuildMember | null,
  closeReason?: string | null,
) {
  const { guild } = member;
  return runSerially(ticketKey(guild.id, openerId), async () => {
    const channel = typeof source === 'function' ? await source() : source;
    if (!channel) return 'This ticket was deleted.';
    const where = eq(tickets.channelId, channel.id);
    const candidate = typeof operation === 'string' ? undefined : operation.closeIfInactive;
    const lastId = channel.lastMessageId;
    if (candidate && (member.id !== guild.client.user.id || !(await isInactive(channel, member)))) {
      return 'Ticket remains open.';
    }
    const ticket = await db.query.tickets.findFirst({ where });
    if (!ticket || ticket.guildId !== guild.id || ticket.openerId !== openerId) return 'This ticket was deleted.';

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
      const embed = new EmbedBuilder().setTitle('Ticket Created')
        .setDescription(`Reopened by ${member}. ${transcriptNotice(config?.transcriptUploads)}`);
      const panel = await sendTicketPanel(channel, embed, ['close_ticket', 'voiceticket_create'], config?.mode);
      return panel ? 'Ticket reopened.' : 'Ticket reopened. The controls are unavailable. Use /close to close the ticket.';
    }

    if (ticket.closed) return 'This ticket is closed.';
    if (operation === 'close' || candidate) {
      if (candidate && config?.autoClose !== true) return 'Ticket remains open.';
      const voice = ticket.voiceId ? await fetchTicketChannel(guild, ticket.voiceId) : null;
      if (candidate) {
        // A reply can arrive while Discord or the database is answering.
        if (lastId !== channel.lastMessageId || voice?.members.size) return 'Ticket remains open.';
        closeReason = 'No activity for at least 24 hours.';
      }
      await voice?.delete();
      const permissions = ticketPermissions(member, [], config?.roleId);
      for (const id of participants) {
        if (id !== guild.client.user.id) permissions.push({ id, type: OverwriteType.Member, deny: ['ViewChannel'] });
      }
      await channel.edit({ name: channel.name.replace(/^ticket-/, 'closed-'), permissionOverwrites: permissions });
      await db.update(tickets).set({ closed: true, voiceId: null }).where(where);
      const embed = new EmbedBuilder().setTitle(`Closed ${channel.name}`).setDescription(`Closed by ${member}.`);
      const reason = closeReason?.trim();
      if (reason) embed.addFields({ name: 'Reason', value: reason.slice(0, 1024) });
      let transcript: string | undefined;
      if (ticketUploadsEnabled(config?.transcriptUploads)) {
        try {
          const chunks = await getMessages<true>(channel, 'infinite');
          const messages = new Collection<string, Message<true>>().concat(...chunks);
          if (messages.size) {
            const history = await buildTranscript(messages);
            // Loading a long ticket and resolving authors may take several minutes.
            const current = await getGuildSettings(guild.id, { fresh: true });
            if (current && ticketUploadsEnabled(current.Tickets?.transcriptUploads)) {
              transcript = await uploadTranscript(history);
            }
          }
        }
        catch (err) {
          logger.warn(err);
          transcript = 'The transcript could not be generated.';
        }
      }

      // The destination and sharing preference can change during the upload.
      const delivery = await getGuildSettings(guild.id, { fresh: true }).catch(err => { logger.warn(err); });
      if (transcript && delivery && ticketUploadsEnabled(delivery.Tickets?.transcriptUploads)) {
        embed.addFields({ name: 'Transcript', value: transcript });
      }
      const panel = await sendTicketPanel(channel, embed, ['reopen_ticket', 'delete_ticket'], config?.mode);
      await Promise.allSettled([
        textChannel(guild, delivery?.Tickets?.logChannelId)?.send({ embeds: [embed] }),
        ...ticket.users.map(async id => (await guild.client.users.fetch(id)).send({ embeds: [embed] })),
      ]);
      return panel ? 'Ticket closed.' : 'Ticket closed. The controls are unavailable. Staff can use /open to reopen this ticket or /delete to delete it.';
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
      if (voice) await voice.permissionOverwrites.edit(target, { ViewChannel: add, Connect: add });
      await db.update(tickets).set({ users }).where(where);
    }
    catch (err) {
      await channel.permissionOverwrites.edit(target, { ViewChannel: included, SendMessages: included, ReadMessageHistory: included }).catch(err => logger.warn(err));
      if (voice) {
        await voice.permissionOverwrites.edit(target, { ViewChannel: included, Connect: included }).catch(err => logger.warn(err));
      }
      throw err;
    }
    if (!add && voice && target.voice.channelId === voice.id) await target.voice.disconnect().catch(err => logger.warn(err));
    await channel.send({ content: `${member} ${add ? 'added' : 'removed'} ${target}.`, allowedMentions: { parse: [] } });
    return add ? 'Member added to the ticket.' : 'Member removed from the ticket.';
  });
}
