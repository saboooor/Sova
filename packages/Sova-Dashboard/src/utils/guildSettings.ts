import { createComponentBuilder } from '@discordjs/builders';
import { settings } from '@sova/drizzle-schema';
import { ChannelType, ComponentType, type APIMessageTopLevelComponent } from 'discord-api-types/v10';
import { eq, sql } from 'drizzle-orm';
import type { getGuild } from './discord';
import type { tursoDb } from './drizzle';

export const auditGroups = [
  { label: 'Channels', items: [['channel', 'All channel events'], ['channelcreate', 'Created'], ['channeldelete', 'Deleted'], ['channelupdate', 'Updated']] },
  { label: 'Members', items: [['member', 'All member events'], ['memberjoin', 'Joined'], ['memberleave', 'Left'], ['membernameupdate', 'Name changed'], ['memberrolesupdate', 'Roles changed']] },
  { label: 'Messages', items: [['message', 'All message events'], ['messagedelete', 'Deleted'], ['messagedeletebulk', 'Bulk deleted'], ['messageupdate', 'Edited']] },
  { label: 'Roles', items: [['role', 'All role events'], ['rolecreate', 'Created'], ['roledelete', 'Deleted'], ['roleupdate', 'Updated']] },
  { label: 'Voice', items: [['voice', 'All voice events'], ['voicejoin', 'Joined'], ['voiceleave', 'Left'], ['voicemove', 'Moved'], ['voicemute', 'Muted'], ['voicedeafen', 'Deafened']] },
] as const;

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

function messageComponents(input: string): APIMessageTopLevelComponent[] {
  try {
    if (input.length > 40_000) throw new Error();
    const components: unknown = JSON.parse(input);
    if (!Array.isArray(components) || !components.length || components.length > 40) throw new Error();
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
      if ('components' in component && Array.isArray(component.components)) component.components.forEach(check);
      if ('accessory' in component) check(component.accessory);
    };
    validated.forEach(check);
    if (count > 40 || textLength > 4000) throw new Error();
    return validated as APIMessageTopLevelComponent[];
  }
  catch {
    throw new InvalidSettings('Add valid message components with up to 4,000 characters of text.');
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
    const message = {
      channelId: channel('channel'),
      message: checked('enabled') ? { components: messageComponents(field('components')) } : false as const,
    };
    const initial = { join: { message: false }, leave: { message: false }, [section]: message } as const;
    await db.insert(settings).values({ Id: guild.id, LeaveJoinMessage: initial }).onConflictDoUpdate({
      target: settings.Id,
      set: { LeaveJoinMessage: sql`json_set(coalesce(${settings.LeaveJoinMessage}, json(${JSON.stringify(initial)})), ${`$.${section}`}, json(${JSON.stringify(message)}))` },
    });
    break;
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
    await save({ Tickets: {
      enabled: checked('enabled'),
      mode,
      categoryId: channel('category', true),
      roleId: role(field('staff')),
      logChannelId: channel('transcripts'),
      mention: ping === 'here' || ping === 'everyone' ? ping : role(ping),
      numbered: checked('numbered'),
      autoClose: checked('autoClose'),
    } });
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
  return section;
}

export async function loadGuildSettings(db: DB, guildId: string) {
  return db.select(dashboardSettings).from(settings).where(eq(settings.Id, guildId)).get();
}
