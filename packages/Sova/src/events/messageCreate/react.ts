import type { Client, Message } from 'discord.js';
import reactionPattern from '~/util/guild/reactionPattern';
import { getGuildSettings } from '~/util/guild/settings';

type Rules = NonNullable<NonNullable<Awaited<ReturnType<typeof getGuildSettings>>>['Reactions']>;
const compiled = new WeakMap<Rules, {
  pattern: ReturnType<typeof reactionPattern>;
  emojis: string[];
}[]>();

export default async (_client: Client, message: Message) => {
  if (!message.inGuild() || message.webhookId || message.author.bot || !message.content) return;
  const rules = (await getGuildSettings(message.guild.id))?.Reactions;
  if (!rules?.length || !message.guild.members.me?.permissionsIn(message.channel).has(['AddReactions', 'ReadMessageHistory'])) return;
  const emojis = new Set<string>();
  let patterns = compiled.get(rules);
  if (!patterns) {
    patterns = [];
    for (const rule of rules) {
      try { patterns.push({ pattern: reactionPattern(rule.pattern, rule.flags), emojis: rule.emojis }); }
      catch (err) { logger.warn(err); }
    }
    compiled.set(rules, patterns);
  }
  for (const rule of patterns) {
    if (rule.pattern.test(message.content)) rule.emojis.forEach(emoji => emojis.add(emoji));
  }
  for (const emoji of emojis) await message.react(emoji).catch(err => logger.warn(err));
};
