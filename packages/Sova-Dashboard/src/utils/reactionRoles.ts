import { OverwriteType, PermissionFlagsBits, Routes, type APIGuildMember, type APIUser } from 'discord-api-types/v10';
import type { RequestEventBase } from '@qwik.dev/router';
import { guildChannel, InvalidSettings, type Guild } from './guildSettings';
import { discordBot } from './discordBot';

const customEmoji = /^(?:<a?:)?([\w]+):(\d{17,20})>?$/;
const snowflake = /^\d{17,20}$/;
const unicodeEmoji = /\p{Extended_Pictographic}|\p{Emoji_Presentation}|\u20e3/u;

export function parseReaction(input: string) {
  const custom = customEmoji.exec(input);
  if (custom) return { key: custom[2]!, route: `${custom[1]}:${custom[2]}` };
  if (snowflake.test(input)) return { key: input, route: undefined };
  if (input.length > 100 || /\s/.test(input) || !unicodeEmoji.test(input)) {
    throw new InvalidSettings('Enter a Unicode emoji or a custom emoji mention such as <:name:123456789012345678>.');
  }
  return { key: input, route: input };
}

export async function checkReactionRolePermissions(
  request: RequestEventBase,
  guildData: Guild,
  field: { channelId: string; roleId: string; toggle: boolean },
) {
  const { guild, roles } = guildData;
  const channel = guildChannel(guildData, field.channelId);
  const targetRole = roles.find(role => role.id === field.roleId);
  if (!targetRole || targetRole.managed || targetRole.id === guild.id) {
    throw new InvalidSettings('Choose a role Sova can assign.');
  }

  const bot = await discordBot<APIUser>(request, Routes.user());
  const botMember = await discordBot<APIGuildMember>(request, Routes.guildMember(guild.id, bot.id));
  const botRoles = new Set(botMember.roles);
  const assigned = roles.filter(role => botRoles.has(role.id));
  const above = assigned.some(role => role.position > targetRole.position
    || (role.position === targetRole.position && BigInt(role.id) < BigInt(targetRole.id)));
  const base = BigInt(roles.find(role => role.id === guild.id)?.permissions ?? '0');
  let permissions = assigned.reduce((acc, role) => acc | BigInt(role.permissions), base);
  const admin = Boolean(permissions & PermissionFlagsBits.Administrator);
  if (!above || (!admin && !(permissions & PermissionFlagsBits.ManageRoles))) {
    throw new InvalidSettings('Sova needs Manage Roles and a role above the role it will assign.');
  }
  if (!field.toggle || admin) return;

  const overwrites = 'permission_overwrites' in channel ? channel.permission_overwrites : undefined;
  if (Array.isArray(overwrites)) {
    const everyone = overwrites.find(row => row.type === OverwriteType.Role && row.id === guild.id);
    if (everyone) permissions = (permissions & ~BigInt(everyone.deny)) | BigInt(everyone.allow);
    const roleOverwrites = overwrites.filter(row => row.type === OverwriteType.Role && botRoles.has(row.id));
    const deny = roleOverwrites.reduce((acc, row) => acc | BigInt(row.deny), 0n);
    const allow = roleOverwrites.reduce((acc, row) => acc | BigInt(row.allow), 0n);
    permissions = (permissions & ~deny) | allow;
    const member = overwrites.find(row => row.type === OverwriteType.Member && row.id === bot.id);
    if (member) permissions = (permissions & ~BigInt(member.deny)) | BigInt(member.allow);
  }
  if (!(permissions & PermissionFlagsBits.ManageMessages)) {
    throw new InvalidSettings('Toggle mode needs Manage Messages in the target channel.');
  }
}
