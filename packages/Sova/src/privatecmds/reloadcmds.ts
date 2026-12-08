import { eq } from 'drizzle-orm';
import loadCommands from '~/events/clientReady/loadCommands';
import type { PrivateCommand } from '~/lists/Objects';
import { customCommands, db } from '~/util/db/drizzle';
import { registerCustomCommands } from '~/util/guild/customCommands';

export const reloadcmds: PrivateCommand = {
  description: 'Reload slash and context command registrations',
  async execute(message, _args, client) {
    await loadCommands(client);
    const guild = client.guilds.cache.get(message.guildId);
    if (guild && await db.query.customCommands.findFirst({ where: eq(customCommands.guildId, guild.id) })) {
      await registerCustomCommands(guild);
    }
    await message.reply('Slash and context commands updated.');
  },
};
