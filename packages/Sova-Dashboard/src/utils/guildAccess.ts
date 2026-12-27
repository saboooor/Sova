import type { RequestEventCommon } from '@qwik.dev/router';
import { PermissionFlagsBits, type RESTGetAPICurrentUserGuildsResult } from 'discord-api-types/v10';
import { getSessionFn } from './auth';
import { fetchData } from './discord';

export async function getGuildAccess(request: RequestEventCommon) {
  const session = await getSessionFn(request);
  if (!session) {
    // This loader can finish before the layout's session check on a direct link.
    if (request.method === 'GET') throw request.redirect(302, '/login');
    return false;
  }

  const guilds = await fetchData<RESTGetAPICurrentUserGuildsResult>('https://discord.com/api/v10/users/@me/guilds?limit=200', request, session.accessToken);
  const guild = guilds.find(item => item.id === request.params.guildId);
  return guild?.owner || !!(BigInt(guild?.permissions ?? '0') & PermissionFlagsBits.Administrator);
}
