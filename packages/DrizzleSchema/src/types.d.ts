import { APIMessageTopLevelComponent } from 'discord-api-types/v10';

type MemberMessageTemplate = { components: APIMessageTopLevelComponent[] };

export type LeaveJoinMessage = {
  channelId?: string;
  message?: MemberMessageTemplate | false;
  draft?: MemberMessageTemplate;
};
export type LeaveJoinMessageSetting = {
  leave: LeaveJoinMessage;
  join: LeaveJoinMessage;
}
export type TicketSettings = {
  enabled?: boolean;
  mode?: 'buttons' | 'reactions';
  categoryId?: string;
  roleId?: string;
  logChannelId?: string;
  mention?: 'here' | 'everyone' | string;
  numbered?: boolean;
  autoClose?: boolean;
  transcriptUploads?: boolean;
};

export type AuditSettings = Partial<Record<string, string>>;
export type AutoReaction = { pattern: string; flags?: string; emojis: string[] };
export type VoiceChatSettings = { categoryId?: string; public?: boolean };
export type SuggestionSettings = { channelId?: string; threads?: boolean };

export type CustomAction =
  | { type: 1; content?: string; embeds?: import('discord-api-types/v10').APIEmbed[]; channelId?: string; ephemeral?: boolean }
  | { type: 2; ms: number }
  | { type: 3; channelId: string; name?: string; topic?: string; parentId?: string | null }
  | { type: 4; roleId: string; add?: boolean; remove?: boolean; toggle?: boolean; name?: string; color?: number; hoist?: boolean };
