import { AttachmentBuilder, DiscordAPIError, RESTJSONErrorCodes, type Client, type Message } from 'discord.js';
import { getGuildSettings } from '~/util/guild/settings';

function canShorten(message: Message<true>) {
  return !message.webhookId && !message.author.bot && message.member && !message.member.permissions.has('Administrator')
    && !message.attachments.size && !message.stickers.size && !message.components.length && !message.messageSnapshots.size
    && !message.poll && !message.pinned && !message.hasThread && message.deletable;
}

export default async (_client: Client, message: Message) => {
  if (!message.inGuild() || !message.content.includes('\n') || !canShorten(message)) return;
  // Gateway updates can mutate the cached message while the file is being sent.
  const { id, author, content, editedTimestamp, channel, guild } = message;
  const lines = content.split('\n').length;
  const unchanged = (current: Message<true>) => current.id === id && current.author.id === author.id
    && current.editedTimestamp === editedTimestamp && current.content === content && canShorten(current);
  const verify = async () => {
    const threshold = (await getGuildSettings(guild.id, { fresh: true }))?.ShortenAfterLines;
    if (!threshold || !Number.isInteger(threshold) || threshold < 1 || lines < threshold || !unchanged(message)) return false;
    // Read a separate snapshot. A late REST response must not overwrite a newer gateway edit.
    const latest = await channel.messages.fetch({ message: id, force: true, cache: false }).catch(err => {
      if (err instanceof DiscordAPIError && err.code === RESTJSONErrorCodes.UnknownMessage) return null;
      throw err;
    });
    return latest && unchanged(latest) && unchanged(message);
  };
  if (!await verify()) return;
  const replacement = await channel.send({
    content: `Long message from ${author}`,
    files: [new AttachmentBuilder(Buffer.from(content), { name: 'message.txt' })],
    allowedMentions: { parse: [] },
  });
  let replaced = false;
  try {
    if (!await verify()) return;
    await message.delete();
    replaced = true;
  }
  finally {
    if (!replaced) await replacement.delete().catch(err => logger.warn(err));
  }
};
