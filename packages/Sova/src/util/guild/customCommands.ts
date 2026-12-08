import { ApplicationCommandType, type Guild } from 'discord.js';
import { eq } from 'drizzle-orm';
import { customCommands, db } from '~/util/db/drizzle';

type SavedCommand = typeof customCommands.$inferSelect;

export function customCommandData(command: Pick<SavedCommand, 'name' | 'description'>) {
  return { name: command.name, description: command.description };
}

export async function registerCustomCommands(guild: Guild) {
  const commands = await db.query.customCommands.findMany({ where: eq(customCommands.guildId, guild.id) });
  if (!commands.length) return;
  const registered = await guild.commands.fetch();
  for (const command of commands) {
    const existing = registered.find(item => item.name === command.name && item.type === ApplicationCommandType.ChatInput);
    if (!existing) await guild.commands.create(customCommandData(command));
    else if (existing.description !== command.description) await existing.edit(customCommandData(command));
  }
}
