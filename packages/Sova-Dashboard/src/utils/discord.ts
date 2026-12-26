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

const guildCache = new Map<string, { data: guildData; expires: number }>();
export async function getGuild(requestEvent: RequestEventBase, noCache = false) {
  const guildId = requestEvent.params.guildId;
  const cached = guildCache.get(guildId);
  if (!noCache && cached && cached.expires > Date.now()) return cached.data;
  const data = await fetchGuildMetadata(guildId, requestEvent);
  guildCache.set(guildId, { data, expires: Date.now() + 30_000 });
  return data;
}

async function fetchGuildMetadata(guildId: string, requestEvent: RequestEventBase) {
  const [guild, channels, roles] = await Promise.all([
    fetchData<APIGuild>(`https://discord.com/api/v10/guilds/${guildId}?with_counts=true`, requestEvent),
    fetchData<RESTGetAPIGuildChannelsResult>(`https://discord.com/api/v10/guilds/${guildId}/channels`, requestEvent),
    fetchData<APIRole[]>(`https://discord.com/api/v10/guilds/${guildId}/roles`, requestEvent),
  ]);

  roles.sort((a, b) => b.position - a.position);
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

  // Discord returns at most 200 bot guilds per page. Keep only the IDs
  // still needed for the current user's dashboard.
  const unmatched = new Set(GuildList.map(guild => guild.id));
  const cursors = new Set<string>();
  let page = BotGuildList;
  while (!isDeveloper && unmatched.size) {
    for (const guild of page) unmatched.delete(guild.id);
    if (page.length < 200 || !unmatched.size) break;
    const cursor = page[page.length - 1].id;
    if (cursors.has(cursor)) throw new Error('Discord repeated a server list page.');
    cursors.add(cursor);
    const direction = BigInt(page[0].id) < BigInt(cursor) ? 'after' : 'before';
    page = await fetchData<APIGuild[]>(
      `https://discord.com/api/v10/users/@me/guilds?limit=200&${direction}=${cursor}`, requestEvent,
    );
  }

  return GuildList.map(guild => ({ ...guild, mutual: isDeveloper || !unmatched.has(guild.id) }));
};