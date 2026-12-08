import { readdirSync } from 'fs';
import { Collection } from 'discord.js';
import { ContextMenuCommand } from '~/lists/Objects';
import { srcDir } from '~/util/misc/runtime';

// Set the contextcommands collection
const contextcommands = new Collection<string, ContextMenuCommand<'Message'> | ContextMenuCommand<'User'>>();

// Register all context menu commands
const contextFiles = readdirSync(`${srcDir}/context`);
await Promise.all(contextFiles.map(async file => {
  const module = await import(`../context/${file}`);
  const context = module.context;
  contextcommands.set(context.name, context);
}));
logger.info(`${contextFiles.length} context menu commands loaded`);

export default contextcommands;