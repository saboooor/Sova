import { Client } from 'discord.js';

export default async (client: Client) => {
  await client.login(process.env.BOT_TOKEN);
  logger.info('Bot logged in');
};