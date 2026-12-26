import { AttachmentBuilder, type InteractionEditReplyOptions } from 'discord.js';

export default function rawReply(value: string, format: 'md' | 'json'): InteractionEditReplyOptions {
  const content = `\`\`\`${format}\n${value}\n\`\`\``;
  if (content.length <= 2000 && !value.includes('```')) {
    return { content, allowedMentions: { parse: [] } };
  }

  const name = format === 'json' ? 'embed.json' : 'message.txt';
  return { files: [new AttachmentBuilder(Buffer.from(value), { name })] };
}
