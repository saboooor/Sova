import type { Client, GuildMember } from 'discord.js';

export default async (client: Client<true>) => {
  const support = client.guilds.cache.get('811354612547190794');
  if (!support?.available) return;
  const ownerRole = support.roles.cache.find(role => role.name === `${client.user.username} User`);
  if (!ownerRole) return;
  const communityRole = support.roles.cache.get('971827078775328858');
  const owners = new Set<string>();
  let complete = true;
  for (const guild of client.guilds.cache.values()) {
    if (guild.available && guild.ownerId) owners.add(guild.ownerId);
    else complete = false;
  }

  async function update(member: GuildMember, roleId: string, add: boolean) {
    try {
      if (add) await member.roles.add(roleId);
      else await member.roles.remove(roleId);
      if (roleId === ownerRole?.id) {
        logger.info(`${add ? 'Added' : 'Removed'} owner role for ${member.user.username}`);
      }
    }
    catch (err) { logger.warn(err); }
  }

  // A member may own many guilds. Visit them once and limit the number of
  // outstanding Discord requests during startup.
  const pending: Promise<void>[] = [];
  for (const member of support.members.cache.values()) {
    const roles = member.roles.cache;
    const owner = owners.has(member.id);
    // A missing owner during startup is not evidence that the role should be removed.
    if ((owner || complete) && roles.has(ownerRole.id) !== owner) pending.push(update(member, ownerRole.id, owner));
    if (communityRole && !roles.has(communityRole.id)) pending.push(update(member, communityRole.id, true));
    if (pending.length >= 5) await Promise.all(pending.splice(0));
  }
  await Promise.all(pending);
};
