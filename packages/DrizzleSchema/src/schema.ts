import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { AuditSettings, AutoReaction, CustomAction, LeaveJoinMessageSetting, SuggestionSettings, TicketSettings, VoiceChatSettings } from './types';

// -------------------- Settings --------------------
export const settings = sqliteTable('settings', {
  Id: text('Id').primaryKey(),
  LeaveJoinMessage: text('LeaveJoinMessage', { mode: 'json' })
    .$type<LeaveJoinMessageSetting>(),
  Tickets: text('Tickets', { mode: 'json' }).$type<TicketSettings>(),
  VoiceChats: text('VoiceChats', { mode: 'json' }).$type<VoiceChatSettings>(),
  Suggestions: text('Suggestions', { mode: 'json' }).$type<SuggestionSettings>(),
  AuditLogs: text('AuditLogs', { mode: 'json' }).$type<AuditSettings>(),
  Reactions: text('Reactions', { mode: 'json' }).$type<AutoReaction[]>(),
  LogChannelId: text('LogChannelId'),
  ShortenAfterLines: integer('ShortenAfterLines'),
});

// -------------------- Sessions --------------------
export const sessions = sqliteTable('sessions', {
  sessionId: text('session_id').primaryKey(),
  discordId: text('discord_id').notNull(),
  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  scope: text('scope').notNull(),
  pfp: text('pfp'),
  accent: text('accent'),
});

export const tickets = sqliteTable('tickets', {
  channelId: text().primaryKey(),
  guildId: text().notNull().references(() => settings.Id, { onDelete: 'cascade' }),
  openerId: text().notNull(),
  users: text({ mode: 'json' }).$type<string[]>().notNull(),
  closed: integer({ mode: 'boolean' }).notNull().default(false),
  voiceId: text().unique(),
}, table => [
  uniqueIndex('tickets_open_owner_idx').on(table.guildId, table.openerId).where(sql`closed = 0`),
]);

export const ticketCounters = sqliteTable('ticket_counters', {
  guildId: text().primaryKey().references(() => settings.Id, { onDelete: 'cascade' }),
  count: integer().notNull(),
});

export const voiceChats = sqliteTable('voice_chats', {
  channelId: text().primaryKey(),
  guildId: text().notNull().references(() => settings.Id, { onDelete: 'cascade' }),
  ownerId: text().notNull(),
}, table => [
  unique().on(table.guildId, table.ownerId),
]);

export const temporaryBans = sqliteTable('temporary_bans', {
  guildId: text().notNull().references(() => settings.Id, { onDelete: 'cascade' }),
  userId: text().notNull(),
  expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
}, table => [
  primaryKey({ columns: [table.guildId, table.userId] }),
  index('temporary_bans_expiry_idx').on(table.expiresAt),
]);

export const reactionRoles = sqliteTable('reaction_roles', {
  guildId: text().notNull().references(() => settings.Id, { onDelete: 'cascade' }),
  channelId: text().notNull(),
  messageId: text().notNull(),
  emoji: text().notNull(),
  roleId: text().notNull(),
  toggle: integer({ mode: 'boolean' }).notNull().default(true),
  silent: integer({ mode: 'boolean' }).notNull().default(false),
}, table => [
  primaryKey({ columns: [table.messageId, table.emoji] }),
  index('reaction_roles_guild_idx').on(table.guildId),
]);

export const customCommands = sqliteTable('custom_commands', {
  guildId: text().notNull().references(() => settings.Id, { onDelete: 'cascade' }),
  name: text().notNull(),
  description: text().notNull(),
  actions: text({ mode: 'json' }).$type<CustomAction[]>().notNull(),
}, table => [
  primaryKey({ columns: [table.guildId, table.name] }),
]);

export const schema = {
  settings,
  sessions,
  tickets,
  ticketCounters,
  voiceChats,
  temporaryBans,
  reactionRoles,
  customCommands,
};
