import { AttachmentBuilder, type Client, type Message } from 'discord.js';
import { getGuildSettings } from '~/util/guild/settings';

export default async (_client: Client, message: Message) => {
  if (!message.inGuild() || message.webhookId || message.author.bot || !message.content.includes('\n')) return;
  if (message.member?.permissions.has('Administrator') || message.attachments.size || message.stickers.size || !message.deletable) return;
  const threshold = (await getGuildSettings(message.guild.id, { fresh: true }))?.ShortenAfterLines;
  if (!threshold || message.content.split('\n').length < threshold) return;

  const attachment = new AttachmentBuilder(Buffer.from(message.content), { name: 'message.txt' });
  const replacement = await message.channel.send({
    content: `Long message from ${message.author}`,
    files: [attachment],
    allowedMentions: { parse: [] },
  });
  try {
    await message.delete();
  }
  catch (err) {
    await replacement.delete().catch(err => logger.warn(err));
    throw err;
  }
};
