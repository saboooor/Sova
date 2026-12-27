import type { Collection, Message, TextBasedChannel } from 'discord.js';

export default async function getMessages<InGuild extends boolean = boolean>(channel: TextBasedChannel, limit: number | 'infinite' = 100, after?: string) {
  const messagechunks = [];
  const boundary = after === undefined ? undefined : BigInt(after);
  let remaining = limit === 'infinite' ? Infinity : limit;
  let before: string | undefined;
  while (remaining > 0) {
    const size = Math.min(100, remaining);
    const messages = await channel.messages.fetch({ limit: size, before });
    // Discord does not allow simultaneous before and after cursors. Walk back
    // from the newest message and enforce the exclusive lower bound locally.
    const chunk = boundary === undefined ? messages : messages.filter(msg => BigInt(msg.id) > boundary);
    if (chunk.size) messagechunks.push(chunk);
    if (chunk.size < size) break;
    before = messages.lastKey();
    remaining -= messages.size;
  }

  return messagechunks as Collection<string, Message<InGuild>>[];
}
