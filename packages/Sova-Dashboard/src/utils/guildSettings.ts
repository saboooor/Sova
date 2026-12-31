import { createComponentBuilder } from '@discordjs/builders';
import { settings } from '@sova/drizzle-schema';
import { ChannelType, ComponentType, type APIMessageTopLevelComponent } from 'discord-api-types/v10';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { getGuild } from './discord';
import type { tursoDb } from './drizzle';
import { auditGroups } from './auditGroups';
import { editorRevision } from './editorRevision';

export const dashboardSettings = {
  LeaveJoinMessage: settings.LeaveJoinMessage,
  Tickets: settings.Tickets,
  VoiceChats: settings.VoiceChats,
  Suggestions: settings.Suggestions,
  AuditLogs: settings.AuditLogs,
  Reactions: settings.Reactions,
  LogChannelId: settings.LogChannelId,
  ShortenAfterLines: settings.ShortenAfterLines,
};

export class InvalidSettings extends Error {}

export type Guild = Awaited<ReturnType<typeof getGuild>>;
export type DB = Awaited<ReturnType<typeof tursoDb>>;

const emptyMessage = { message: false } as const;

export function messageRevision(saved: unknown) {
  return editorRevision(saved ?? emptyMessage);
}

function messageComponents(input: string, enabled: boolean): APIMessageTopLevelComponent[] {
  try {
    if (input.length > 40_000) throw new Error();
    const components: unknown = JSON.parse(input);
    if (!Array.isArray(components) || (enabled && !components.length) || components.length > 40) throw new Error();
    const validated = components.map(component => {
      if (!component || ![
        ComponentType.Container, ComponentType.MediaGallery, ComponentType.Section, ComponentType.Separator, ComponentType.TextDisplay,
      ].includes(component.type)) throw new Error();
      return createComponentBuilder(component).toJSON();
    });

    let count = 0;
    let textLength = 0;
    const check = (component: unknown) => {
      if (!component || typeof component !== 'object') return;
      if ('type' in component) count++;
      if ('content' in component && typeof component.content === 'string') textLength += component.content.length;
      if ('components' in component && Array.isArray(component.components)) {
        if (enabled && !component.components.length) throw new Error();
        component.components.forEach(check);
      }
      if ('accessory' in component) check(component.accessory);
    };
    validated.forEach(check);
    if (count > 40 || textLength > 4000) throw new Error();
    return validated as APIMessageTopLevelComponent[];
  }
  catch {
    throw new InvalidSettings('Check the text, image URLs and containers. Use up to 40 components and 4,000 characters of text.');
  }
}

export function formField(data: Record<string, unknown>, name: string) {
  const value = data[name];
  if (typeof value === 'string') return value;
  if (value === undefined) return '';
  throw new InvalidSettings('Invalid form value.');
}

export function guildChannel({ channels }: Guild, id: string, category = false) {
  const channel = channels.find(item => item.id === id);
  if (!channel || (category ? channel.type !== ChannelType.GuildCategory
    : channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)) {
    throw new InvalidSettings('Choose a channel in this server.');
  }
  return channel;
}

export async function saveGuildSettings(db: DB, guildData: Guild, data: Record<string, unknown>) {
  const { guild, roles } = guildData;
  const field = (name: string) => formField(data, name);
  const checked = (name: string) => field(name) === 'on';
  const channel = (name: string, category = false) => {
    const id = field(name);
    return id ? guildChannel(guildData, id, category).id : undefined;
  };
  const role = (id: string) => {
    if (!id) return undefined;
    if (id === guild.id || !roles.some(item => item.id === id)) throw new InvalidSettings('Choose a role in this server.');
    return id;
  };
  const save = (values: Omit<Partial<typeof settings.$inferInsert>, 'Id'>) => db.insert(settings)
    .values({ Id: guild.id, ...values }).onConflictDoUpdate({ target: settings.Id, set: values });

  const section = field('section');
  switch (section) {
  case 'join':
  case 'leave': {
    const enabled = checked('enabled');
    const components = messageComponents(field('components'), enabled);
    const message = {
      channelId: channel('channel'),
      // Old and new bots both read only message. Disabled drafts must never be sent.
      message: enabled ? { components } : false as const,
      draft: !enabled && components.length ? { components } : undefined,
    };
    const conflict = 'This message changed. Reopen the builder and review it before saving.';
    // Compare only this event. An independent edit to the other message can proceed.
    const key = `$.${section}`;
    const current = sql<string>`coalesce(json_extract(${settings.LeaveJoinMessage}, ${key}), ${JSON.stringify(emptyMessage)})`;
    const row = await db.select({ raw: current }).from(settings).where(eq(settings.Id, guild.id)).get();
    const raw = row?.raw ?? JSON.stringify(emptyMessage);
    if (await messageRevision(JSON.parse(raw)) !== field('messageRevision')) throw new InvalidSettings(conflict);

    const initial = { join: emptyMessage, leave: emptyMessage, [section]: message };
    const set = {
      LeaveJoinMessage: sql`json_set(coalesce(${settings.LeaveJoinMessage}, json(${JSON.stringify(initial)})), ${key}, json(${JSON.stringify(message)}))`,
    };
    const unchanged = sql`${current} = ${raw}`;
    const result = row
      ? await db.update(settings).set(set).where(and(eq(settings.Id, guild.id), unchanged)).returning({ id: settings.Id })
      : await db.insert(settings).values({ Id: guild.id, LeaveJoinMessage: initial }).onConflictDoUpdate({
        target: settings.Id, set, setWhere: unchanged,
      }).returning({ id: settings.Id });
    if (!result.length) throw new InvalidSettings(conflict);
    return messageRevision(message);
  }
  case 'voicechats':
    await save({ VoiceChats: { categoryId: channel('category', true), public: checked('public') } });
    break;
  case 'suggestions':
    await save({ Suggestions: { channelId: channel('channel'), threads: checked('threads') } });
    break;
  case 'general': {
    const lines = Number(field('lines'));
    if (!Number.isInteger(lines) || lines < 0 || lines > 2000) {
      throw new InvalidSettings('Choose a line threshold between 0 and 2,000.');
    }
    await save({ LogChannelId: channel('channel') ?? null, ShortenAfterLines: lines });
    break;
  }
  case 'tickets': {
    const mode = field('mode');
    if (mode !== 'buttons' && mode !== 'reactions') throw new InvalidSettings('Choose buttons or reactions.');
    const ping = field('ping');
    const uploads = field('transcriptUploads');
    if (uploads && uploads !== 'on') throw new InvalidSettings('Choose whether to upload ticket transcripts.');
    const conflict = 'Ticket settings changed. Refresh the page and review them before saving.';
    // Compare the form with the decoded settings, then guard the write with the
    // original JSON text. Older rows can use different spacing or escaping.
    const row = await db.select({ ticket: settings.Tickets, raw: sql<string | null>`${settings.Tickets}` })
      .from(settings).where(eq(settings.Id, guild.id)).get();
    if (field('ticketRevision') !== JSON.stringify(row?.ticket ?? null)) throw new InvalidSettings(conflict);
    const next = {
      ...row?.ticket,
      enabled: checked('enabled'),
      mode,
      categoryId: channel('category', true),
      roleId: role(field('staff')),
      logChannelId: channel('transcripts'),
      mention: ping === 'here' || ping === 'everyone' ? ping : role(ping),
      numbered: checked('numbered'),
      autoClose: checked('autoClose'),
      transcriptUploads: uploads === 'on',
    } satisfies typeof settings.$inferInsert.Tickets;
    const result = row?.raw == null
      ? await db.insert(settings).values({ Id: guild.id, Tickets: next }).onConflictDoUpdate({
        target: settings.Id,
        set: { Tickets: next },
        setWhere: isNull(settings.Tickets),
      }).returning({ id: settings.Id })
      : await db.update(settings).set({ Tickets: next })
        .where(and(eq(settings.Id, guild.id), sql`${settings.Tickets} = ${row.raw}`))
        .returning({ id: settings.Id });
    if (!result.length) throw new InvalidSettings(conflict);
    break;
  }
  case 'audit': {
    const logs: Record<string, string> = {};
    for (const key of ['all', ...auditGroups.flatMap(group => group.items.map(([key]) => key))]) {
      const destination = channel(key);
      if (destination) logs[key] = destination;
    }
    await save({ AuditLogs: logs });
    break;
  }
  default:
    throw new InvalidSettings('Unknown settings section.');
  }
}

export async function loadGuildSettings(db: DB, guildId: string) {
  return db.select(dashboardSettings).from(settings).where(eq(settings.Id, guildId)).get();
}
