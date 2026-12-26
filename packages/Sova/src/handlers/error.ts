import { Client } from 'discord.js';
export default (client: Client) => {
  // Log any REST errors (mostly for debugging, since these don't necessarily need to be reported)
  client.rest.on('rateLimited', (info) => logger.warn(`Encountered ${info.method} rate limit!`));

  // Register events for disconnect, reconnect, warn, and error
  client.on('disconnect', () => { logger.info('Bot is disconnecting...'); });
  client.on('reconnecting', () => { logger.info('Bot reconnecting...'); });
  client.on('warn', error => { logger.warn(error); });
  client.on('error', error => { logger.error(error); });

  logger.info('Error Handler Loaded');
};