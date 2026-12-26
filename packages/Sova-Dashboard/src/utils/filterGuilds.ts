export function filterGuilds<T extends { id: string; name: string; mutual: boolean }>(guilds: readonly T[], query: string) {
  const search = query.trim().normalize().toLowerCase();
  const managed: T[] = [];
  const invitable: T[] = [];

  for (const guild of guilds) {
    if (search && !guild.id.includes(search) && !guild.name.normalize().toLowerCase().includes(search)) continue;
    if (guild.mutual) managed.push(guild);
    else invitable.push(guild);
  }
  return { managed, invitable };
}
