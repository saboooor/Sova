import type { Guild } from 'discord.js';

// Leave Discord autolinks, Markdown link labels and link destinations intact.
const urlPattern = /(?<!<|\[|\]\()https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&//=]*)/g;
const timestampPattern = /<t:(\d{1,13})(?::([tTdDfFR]))?>/g;
const mentionPattern = /<(#|@&|@!?)(\d{17,20})>/g;
const date = { month: 'long', day: 'numeric', year: 'numeric' } as const;
const time = { hour: 'numeric', minute: 'numeric', hour12: true } as const;
const fullTime = { ...time, second: 'numeric' } as const;
const formats = {
  t: new Intl.DateTimeFormat('default', time),
  T: new Intl.DateTimeFormat('default', fullTime),
  d: new Intl.DateTimeFormat('default', { ...date, month: 'numeric' }),
  D: new Intl.DateTimeFormat('default', date),
  f: new Intl.DateTimeFormat('default', { ...date, ...fullTime }),
  F: new Intl.DateTimeFormat('default', { ...date, ...fullTime, weekday: 'long' }),
};

async function resolveMention(guild: Guild, kind: string, id: string) {
  if (kind === '#') {
    const channel = await guild.channels.fetch(id).catch(() => null);
    return `**#${channel?.name ?? 'Unknown Channel'}**`;
  }
  if (kind === '@&') {
    const role = await guild.roles.fetch(id).catch(() => null);
    return `**@${role?.name ?? 'Unknown Role'}**`;
  }
  const user = await guild.client.users.fetch(id).catch(() => null);
  return `**@${user?.username ?? 'Unknown User'}**`;
}

// Share successful and missing lookups only for the lifetime of this transcript.
export function createMentionParser(guild: Guild) {
  const names = new Map<string, Promise<string>>();
  return async (text: string) => {
    const formatted = text.replace(urlPattern, url => `[${url}](${url})`)
      .replace(timestampPattern, (raw, seconds: string, style?: keyof typeof formats | 'R') => {
        const value = new Date(Number(seconds) * 1000);
        if (!Number.isFinite(value.getTime())) return raw;
        const formatter = formats[style && style !== 'R' ? style : 'f'];
        return `**${formatter.format(value)}**`;
      });

    let parsed = '';
    let position = 0;
    for (const match of formatted.matchAll(mentionPattern)) {
      const kind = match[1] === '@!' ? '@' : match[1]!;
      const id = match[2]!;
      const key = kind + id;
      let name = names.get(key);
      if (!name) {
        name = resolveMention(guild, kind, id);
        names.set(key, name);
      }
      parsed += formatted.slice(position, match.index) + await name;
      position = match.index + match[0].length;
    }
    return parsed + formatted.slice(position);
  };
}

export default function parseMentions(text: string, guild: Guild) {
  return createMentionParser(guild)(text);
}
