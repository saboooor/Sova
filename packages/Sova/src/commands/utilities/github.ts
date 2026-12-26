import { ButtonBuilder, ButtonStyle, ContainerBuilder, MessageFlags } from 'discord.js';
import type { Command } from '~/lists/Objects';

const repositoryName = /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/;
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Sova-Discord-Bot' };
const unavailable = 'GitHub could not return this repository. Please try again later.';

interface Repository {
  full_name: string;
  owner: { avatar_url: string };
  parent?: { full_name: string };
  description: string | null;
  created_at: string;
  pushed_at: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  subscribers_count: number;
  language: string | null;
  size: number;
  license: { name: string; url: string | null } | null;
  topics?: string[];
}

async function lookup(repo: string): Promise<Repository | string> {
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}`, { headers, signal: AbortSignal.timeout(8000) });
    if (response.status === 404) return 'That public repository was not found. Check the owner and repository name.';
    if (response.status === 403 || response.status === 429) return 'GitHub is limiting access. Try again later.';
    if (!response.ok) return unavailable;

    const data = await response.json() as Repository;
    if (typeof data?.full_name !== 'string' || !repositoryName.test(data.full_name)
      || !data.owner?.avatar_url?.startsWith('https://') || !URL.canParse(data.owner.avatar_url)
      || !Number.isFinite(Date.parse(data.created_at)) || (data.pushed_at && !Number.isFinite(Date.parse(data.pushed_at)))
      || ![data.stargazers_count, data.forks_count, data.open_issues_count, data.subscribers_count].every(Number.isInteger)
      || (data.topics && !Array.isArray(data.topics))) return unavailable;
    return data;
  }
  catch { return unavailable; }
}

export const github: Command = {
  description: 'Get info on any GitHub repository',
  defer: true,
  cmd: cmd => cmd.addStringOption(stringOption => stringOption
    .setName('repo')
    .setDescription('A public repository, such as saboooor/Sova, or its GitHub URL')
    .setRequired(true)
    .setAutocomplete(true),
  ),
  async autoComplete(_, interaction) {
    const value = interaction.options.getFocused().trim();
    if (!value) return interaction.respond([]);
    const params = new URLSearchParams({ q: value, per_page: '25' });
    const results: { name: string; value: string }[] = [];
    try {
      const response = await fetch(`https://api.github.com/search/repositories?${params}`, {
        headers, signal: AbortSignal.timeout(1800),
      });
      if (response.ok) {
        const data = await response.json() as { items?: ({ full_name?: unknown } | null)[] };
        for (const item of data.items ?? []) {
          const full_name = item?.full_name;
          if (typeof full_name !== 'string' || full_name.length > 100 || !repositoryName.test(full_name)) continue;
          results.push({ name: full_name, value: full_name });
          if (results.length === 25) break;
        }
      }
    }
    catch { /* Manual repository entry still works when search is unavailable. */ }
    await interaction.respond(results);
  },
  async execute(interaction) {
    const repo = interaction.options.getString('repo', true).trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '');
    if (!repositoryName.test(repo)) {
      await interaction.editReply('Enter a GitHub repository as owner/name or https://github.com/owner/name.');
      return;
    }
    const data = await lookup(repo);
    if (typeof data === 'string') {
      await interaction.editReply(data);
      return;
    }

    const url = `https://github.com/${data.full_name}`;
    const heading = [`# [${data.full_name}](${url})`];
    if (data.parent) heading.push(`-# forked from [${data.parent.full_name}](https://github.com/${data.parent.full_name})`);
    if (data.description) heading.push(data.description);
    const dates = [`**Created:** <t:${Math.floor(Date.parse(data.created_at) / 1000)}>`];
    if (data.pushed_at) dates.push(`**Updated:** <t:${Math.floor(Date.parse(data.pushed_at) / 1000)}>`);

    const button = (count: number, label: string, emoji: string, path: string) => new ButtonBuilder()
      .setLabel(`${count} ${label}`).setEmoji({ name: emoji }).setStyle(ButtonStyle.Link).setURL(`${url}/${path}`);
    const panel = new ContainerBuilder()
      .addSectionComponents(section => section
        .addTextDisplayComponents(
          text => text.setContent(heading.join('\n')),
          text => text.setContent(dates.join('\n')),
        )
        .setThumbnailAccessory(thumb => thumb.setURL(data.owner.avatar_url)),
      )
      .addActionRowComponents(row => row.addComponents(
        button(data.stargazers_count, 'stars', '⭐', 'stargazers'),
        button(data.forks_count, 'forks', '🍴', 'forks'),
        button(data.open_issues_count, 'issues', '❗', 'issues'),
        button(data.subscribers_count, 'watchers', '👀', 'watchers'),
      ));

    const details: string[] = [];
    if (data.language) details.push(`**Language:** ${data.language}`);
    if (data.size) details.push(`**Size:** ${data.size / 1000} MB`);
    if (data.license) {
      const { name, url } = data.license;
      details.push(url ? `**License:** [${name}](${url})` : `**License:** ${name}`);
    }
    if (data.topics?.length) details.push(`-# ${data.topics.join(', ')}`);
    if (details.length) panel.addSeparatorComponents(separator => separator)
      .addTextDisplayComponents(text => text.setContent(details.join('\n')));

    await interaction.editReply({ components: [panel], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
  },
};
