import type { Client, GuildMember } from 'discord.js';
import memberMessage from '~/util/guild/memberMessage';

export default async (_client: Client, member: GuildMember) => memberMessage(member, 'join');
