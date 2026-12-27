import { type Client, EmbedBuilder } from 'discord.js';

export default async function addVote(userId: string, client: Client) {
  const channel = client.guilds.cache.get('811354612547190794')?.channels.cache.get('931848198773948427');
  if (!channel?.isSendable()) throw new Error('The vote notification channel is unavailable.');

  const embed = new EmbedBuilder()
    .setColor('Random')
    .setTitle('Vote Received!')
    .setDescription(`Thank you for voting, <@${userId}>!`);
  await channel.send({ embeds: [embed] });
  logger.info(`Got vote from ${client.users.cache.get(userId)?.username ?? userId}!`);
}
