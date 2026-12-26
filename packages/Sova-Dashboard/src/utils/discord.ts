import { RequestEventBase } from '@qwik.dev/router';
import { APIGuild, APIRole, RESTGetAPIGuildChannelsResult, PermissionFlagsBits, RESTError, RESTRateLimit } from 'discord-api-types/v10';

export async function fetchData<T>(url: string, props: RequestEventBase, accessToken?: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      authorization: `${accessToken ? `Bearer ${accessToken}` : `Bot ${props.env.get('BOT_TOKEN')}`}`,
    },
  }).catch((err: any) => {
    console.log(err);
  });
  if (!res) throw new Error(`Fetch failed for ${url}`);

  const data: RESTError | RESTRateLimit | any = await res.json();
  if ('retry_after' in data) {
    console.log(`${data.message}, retrying after ${data.retry_after * 1000}ms`);
    await new Promise((r) => setTimeout(r, data.retry_after * 1000));
    return await fetchData<T>(url, props, accessToken);
  }
  if ('code' in data) throw new Error(`${url} error ${data.code}`);

  return data;
}

interface guildData {
  guild: APIGuild,
  channels: RESTGetAPIGuildChannelsResult,
  roles: APIRole[],
}

interface GuildCacheEntry { data?: guildData; expires: number }
const guildCache = new Map<string, GuildCacheEntry>();

export async function getGuild(requestEvent: RequestEventBase, noCache = false) {
  const guildId = requestEvent.params.guildId;
  const cached = guildCache.get(guildId);
  const now = Date.now();
  if (!noCache && cached?.data && cached.expires > now) return cached.data;

  // Entries are inserted in expiry order. Keep only data in the shared cache,
  // so each Worker request owns its own network operations.
  for (const [id, entry] of guildCache) {
    if (entry.expires > now) break;
    guildCache.delete(id);
  }
  guildCache.delete(guildId);
  const entry: GuildCacheEntry = { expires: now + 30_000 };
  guildCache.set(guildId, entry);
  try {
    // A newer refresh replaces the entry. An older request finishing last
    // can only update its own detached object.
    entry.data = await fetchGuildMetadata(guildId, requestEvent);
    return entry.data;
  }
  catch (err) {
    if (guildCache.get(guildId) === entry) guildCache.delete(guildId);
    throw err;
  }
}

async function fetchGuildMetadata(guildId: string, requestEvent: RequestEventBase) {
  const [guild, channels] = await Promise.all([
    fetchData<APIGuild>(`https://discord.com/api/v10/guilds/${guildId}?with_counts=true`, requestEvent),
    fetchData<RESTGetAPIGuildChannelsResult>(`https://discord.com/api/v10/guilds/${guildId}/channels`, requestEvent),
  ]);

  const roles = [...guild.roles].sort((a, b) => b.position - a.position);
  const position = (channel: RESTGetAPIGuildChannelsResult[number]) =>
    'position' in channel && typeof channel.position === 'number' ? channel.position : 0;
  channels.sort((a, b) => position(a) - position(b));
  return { guild, channels, roles };
}

export async function getBotAndUserGuilds(accessToken: string, requestEvent: RequestEventBase, isDeveloper?: boolean) {
  let GuildList = await fetchData<APIGuild[]>('https://discord.com/api/v10/users/@me/guilds', requestEvent, accessToken);
  if (GuildList instanceof Error) return GuildList;
  const BotGuildList = await fetchData<APIGuild[]>('https://discord.com/api/v10/users/@me/guilds', requestEvent);
  if (BotGuildList instanceof Error) return BotGuildList;

  // Only list guilds whose settings the user can administer.
  GuildList = GuildList.filter(guild =>
    guild.owner || Boolean(BigInt(guild.permissions ?? '0') & PermissionFlagsBits.Administrator),
  );

  // mark mutual guilds
  const GuildWithMutual = GuildList.map(guild => {
    return {
      ...guild,
      mutual: isDeveloper ? true : BotGuildList.some(botguild => botguild.id == guild.id),
    };
  });

  return GuildWithMutual;
};