import type { Client, GuildMember, PartialGuildMember } from 'discord.js';
import memberMessage from '~/util/guild/memberMessage';

export default async (_client: Client, member: GuildMember | PartialGuildMember) => memberMessage(member, 'leave');
