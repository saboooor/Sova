import { Collection, type GuildMember, Message } from 'discord.js';
import { createMentionParser } from './parseMentions';

import panelContent from './panelContent';

export default async function getTranscript(messages: Collection<string, Message<true>>) {
  return uploadTranscript(await buildTranscript(messages));
}

export async function buildTranscript(messages: Collection<string, Message<true>>) {
  const channel = messages.first()!.channel;
  const parseMentions = createMentionParser(channel.guild);
  const members = new Map<string, GuildMember | null>();
  const logs: Transcript = {
    guild: {
      id: channel.guild.id,
      name: channel.guild.name,
      icon: channel.guild.iconURL() ?? undefined,
    },
    channel: {
      id: channel.id,
      name: channel.name,
    },
    time: Date.now(),
    logs: [],
  };
  for (const msg of messages.values()) {
    let member = msg.member ?? members.get(msg.author.id);
    if (member === undefined) {
      member = await channel.guild.members.fetch(msg.author.id).catch(() => null);
      members.set(msg.author.id, member);
    }
    const json: MessageJSON = {
      id: msg.id,
      time: Number(msg.createdAt),
      author: {
        avatar: member?.avatarURL() ?? msg.author.avatarURL() ?? 'https://cdn.discordapp.com/embed/avatars/0.png',
        name: member?.displayName ?? msg.author.username ?? 'Unknown User',
        color: member?.displayHexColor ?? undefined,
      },
      content: msg.content ? await parseMentions(msg.content) : undefined,
      reactions: msg.reactions.cache.size > 0 ? msg.reactions.cache.map(r => ({ name: `${r.emoji}`, count: r.count })) : undefined,
      attachments: msg.attachments.size > 0 ? msg.attachments.map(a => ({ name: a.name, url: a.url })) : undefined,
      embeds: msg.embeds && msg.embeds.length ? [] : undefined,
    };
    if (!json.content && msg.components?.length) json.content = await panelContent(msg, parseMentions);
    if (msg.embeds && msg.embeds.length) {
      for (const MsgEmbed of msg.embeds) {
        const embedjson: EmbedJSON = {};
        if (MsgEmbed.color) embedjson.color = MsgEmbed.color.toString(16);
        if (MsgEmbed.author) embedjson.author = MsgEmbed.author;
        if (MsgEmbed.title) embedjson.title = MsgEmbed.title;
        if (MsgEmbed.description) embedjson.description = await parseMentions(MsgEmbed.description);
        if (MsgEmbed.fields && MsgEmbed.fields[0]) {
          embedjson.fields = [];
          for (const field of MsgEmbed.fields) {
            const value = await parseMentions(field.value);
            embedjson.fields.push({ name: field.name, value, inline: field.inline });
          }
        }
        if (MsgEmbed.thumbnail) embedjson.thumb = MsgEmbed.thumbnail.url;
        if (MsgEmbed.image) embedjson.image = MsgEmbed.image.url;
        if (MsgEmbed.footer) embedjson.footer = MsgEmbed.footer.text;
				json.embeds!.push(embedjson);
      }
    }
    logs.logs.push(json);
  }
  logs.logs.reverse();
  return logs;
}

export async function uploadTranscript(logs: Transcript) {
  const response = await fetch('https://transcript.luminescent.dev', {
    method: 'POST',
    body: JSON.stringify(logs),
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Transcript upload failed (HTTP ${response.status}).`);

  // The link is used directly as a Discord embed field. Fail here so callers
  // can still send the ticket controls or publish the suggestion decision.
  const invalid = new Error('Transcript service returned an invalid link.');
  const body = (await response.text()).trim();
  let link = body;
  if (body.startsWith('"')) {
    try { link = JSON.parse(body); }
    catch { throw invalid; }
  }
  if (!/^https:\/\/\S+$/i.test(link)) throw invalid;
  const url = URL.parse(link);
  if (!url || url.username || url.password || url.href.length > 1024) throw invalid;
  return url.href;
}

declare type Transcript = {
  guild?: {
    id: string;
    name: string;
    icon?: string;
  };
	channel: {
    id: string;
    name: string;
  }
	time: number;
	logs: MessageJSON[];
}

declare type MessageJSON = {
  id: string;
	time: number;
	author: {
		avatar: string | null;
		name: string;
		color?: string;
	};
	content?: string;
  reactions?: {
    name: string;
    count: number;
  }[];
  attachments?: {
    name: string;
    url: string;
  }[];
	embeds?: EmbedJSON[];
}

declare type EmbedJSON = {
	color?: string;
	author?: {
		name: string;
		url?: string;
		icon_url?: string;
	};
	title?: string;
	description?: string;
	fields?: {
		name: string;
		value: string;
		inline?: boolean;
	}[];
	thumb?: string;
	image?: string;
	footer?: string;
}