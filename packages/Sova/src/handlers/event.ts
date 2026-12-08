import { Client } from 'discord.js';
import { readdirSync } from 'fs';
import { srcDir } from '~/util/misc/runtime';

export default async (client: Client) => {
  const eventFolders = readdirSync(`${srcDir}/events/`);
  let listeners = 0;
  await Promise.all(
    eventFolders.map(async (event) => {
      const jsFiles = readdirSync(`${srcDir}/events/${event}`).filter(subfile => subfile.endsWith('.js') || subfile.endsWith('.ts'));
      await Promise.all(
        jsFiles.map(async (file) => {
          const module = await import(`../events/${event}/${file}`);

          const listener = module.default;
          client.on(event, async (...args) => {
            try { await listener(client, ...args); }
            catch (err) { logger.error(err); }
          });
        }),
      );
      listeners += jsFiles.length;
    }),
  );
  logger.info(`${listeners} event listeners loaded`);
};