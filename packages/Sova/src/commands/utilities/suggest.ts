import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, Collection, EmbedBuilder, ThreadAutoArchiveDuration, type GuildMember, type GuildTextBasedChannel, type Message, type SlashCommandSubcommandBuilder } from 'discord.js';
import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import { logChannel, textChannel } from '~/util/guild/channels';
import runSerially from '~/util/guild/runSerially';
import { getGuildSettings } from '~/util/guild/settings';
import getMessages from '~/util/messages/getMessages';
import getTranscript from '~/util/messages/getTranscript';

const votes = ['👍', '👎'] as const;
const bell = '🔔';
const openTitle = 'Suggestion';

function decisionOptions(sub: SlashCommandSubcommandBuilder, name: 'approve' | 'deny') {
  return sub.setName(name).setDescription(`${name === 'approve' ? 'Approve' : 'Deny'} a suggestion`)
    .addStringOption(option => option.setName('messageid').setDescription('The suggestion message ID').setRequired(true).setAutocomplete(true))
    .addStringOption(option => option.setName('response').setDescription('Your response to the suggestion').setMaxLength(1024));
}

function suggestionChannel(channel: GuildTextBasedChannel | null | undefined) {
  return channel?.isThread() && channel.parent?.isTextBased() ? channel.parent : channel;
}

function isOpenSuggestion(message: Message, botId: string) {
  return message.author.id === botId && message.embeds[0]?.title === openTitle;
}

function canReadSuggestions(member: GuildMember, channel: GuildTextBasedChannel) {
  const required = ['ViewChannel', 'ReadMessageHistory'] as const;
  return member.permissionsIn(channel).has(required) && member.guild.members.me?.permissionsIn(channel).has(required);
}

function voteResults(message: Message) {
  const counts = votes.map(emoji => {
    const reaction = message.reactions.cache.get(emoji);
    return reaction ? Math.max(0, reaction.count - Number(reaction.me)) : 0;
  });
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return 'No votes.';
  return counts.map((count, i) => `${votes[i]} **${count}** (${Math.round(count / total * 100)}%)`).join('\n');
}

export const suggest: Command<'cached'> = {
  description: 'Create a suggestion, check votes, or make a decision',
  cooldown: 10,
  defer: true,
  flags: ['Ephemeral'],
  cmd: cmd => guildOnly(cmd)
    .addSubcommand(sub => sub.setName('create').setDescription('Create a suggestion')
      .addStringOption(option => option.setName('suggestion').setDescription('What do you suggest?').setRequired(true).setMaxLength(1024)))
    .addSubcommand(sub => sub.setName('results').setDescription('Privately view the votes on an open suggestion')
      .addStringOption(option => option.setName('messageid').setDescription('Suggestion message ID. Omit in its discussion thread.').setAutocomplete(true)))
    .addSubcommand(sub => decisionOptions(sub, 'approve'))
    .addSubcommand(sub => decisionOptions(sub, 'deny')),
  async autoComplete(client, interaction) {
    if (interaction.options.getSubcommand() !== 'results' && !interaction.memberPermissions?.has('Administrator')) {
      await interaction.respond([]);
      return;
    }
    const config = (await getGuildSettings(interaction.guild.id))?.Suggestions;
    const channel = suggestionChannel(textChannel(interaction.guild, config?.channelId) ?? interaction.channel);
    if (!channel || !canReadSuggestions(interaction.member, channel)) {
      await interaction.respond([]);
      return;
    }

    const query = interaction.options.getFocused().toLowerCase();
    const messages = await channel.messages.fetch({ limit: 100 });
    const choices = messages.filter(msg => isOpenSuggestion(msg, client.user.id) &&
      (msg.id.includes(query) || msg.embeds[0]?.description?.toLowerCase().includes(query)))
      .first(25).map(msg => ({
        name: (msg.id === interaction.channelId ? 'This suggestion' : msg.embeds[0]?.description ?? msg.id).slice(0, 100),
        value: msg.id,
      }));
    await interaction.respond(choices);
  },
  async execute(interaction, client) {
    const { guild, member, options, user } = interaction;
    const config = (await getGuildSettings(guild.id, { fresh: true }))?.Suggestions;
    const channel = suggestionChannel(textChannel(guild, config?.channelId) ?? interaction.channel);
    if (!channel?.isSendable()) {
      await interaction.editReply('Choose a text channel for suggestions.');
      return;
    }

    const subcommand = options.getSubcommand();
    if (subcommand === 'create') {
      const permissions = guild.members.me?.permissionsIn(channel);
      const threads = config?.threads !== false && [ChannelType.GuildText, ChannelType.GuildAnnouncement].some(type => type === channel.type);
      if (!permissions?.has(['ViewChannel', 'SendMessages', 'EmbedLinks', 'AddReactions', 'ReadMessageHistory'])
        || (threads && !permissions.has(['CreatePublicThreads', 'SendMessagesInThreads']))) {
        await interaction.editReply('I need permission to post embeds, add reactions, and create enabled discussion threads in the suggestion channel.');
        return;
      }
      const embed = new EmbedBuilder().setTitle(openTitle)
        .setAuthor({ name: member.displayName, iconURL: member.displayAvatarURL(), url: `https://discord.com/users/${user.id}` })
        .setDescription(options.getString('suggestion', true))
        .setFooter({ text: 'React with 🔔 to be notified when this suggestion is decided.' });
      const message = await channel.send({ embeds: [embed] });
      try {
        for (const emoji of [...votes, bell]) await message.react(emoji);
        if (threads) await message.startThread({ name: `Suggestion by ${member.displayName}`.slice(0, 100), autoArchiveDuration: ThreadAutoArchiveDuration.OneDay });
      }
      catch (err) {
        await message.delete().catch(err => logger.warn(err));
        throw err;
      }
      await interaction.editReply(`[Suggestion created](${message.url}).`);
      return;
    }

    const viewing = subcommand === 'results';
    if (viewing) {
      if (!canReadSuggestions(member, channel)) {
        await interaction.editReply('You and Sova need to be able to read the suggestion channel and its history.');
        return;
      }
    }
    else {
      if (!member.permissions.has('Administrator')) {
        await interaction.editReply('Only administrators can approve or deny suggestions.');
        return;
      }
      if (!guild.members.me?.permissionsIn(channel).has('ManageMessages')) {
        await interaction.editReply('I need Manage Messages in the suggestion channel.');
        return;
      }
    }

    const threadId = viewing && interaction.channel?.isThread() && interaction.channel.parentId === channel.id
      ? interaction.channel.id : null;
    const id = options.getString('messageid')?.trim() ?? threadId;
    if (!id || !/^\d{17,20}$/.test(id)) {
      await interaction.editReply('Enter a valid suggestion message ID.');
      return;
    }
    const result = await runSerially(`suggestion:${id}`, async () => {
      const message = await channel.messages.fetch({ message: id, force: true }).catch(() => null);
      if (!message || !isOpenSuggestion(message, client.user.id)) return 'That open suggestion could not be found in this channel.';

      const results = voteResults(message);
      if (viewing) return `**[Live suggestion results](${message.url})**\n${results}`;

      const original = message.embeds[0]!;
      const approved = subcommand === 'approve';
      const decision = approved ? 'Approved' : 'Denied';
      const embed = new EmbedBuilder(original.toJSON()).setTitle(`Suggestion (${decision})`)
        .setColor(approved ? 0x2ECC71 : 0xE74C3C).setFooter({ text: `${decision} by ${user.username}` }).setTimestamp()
        .addFields({ name: 'Results', value: results });
      const response = options.getString('response');
      if (response) embed.addFields({ name: 'Response', value: response });

      const thread = message.hasThread ? await guild.channels.fetch(message.id).catch(() => null) : null;
      if (thread?.isThread() && guild.members.me?.permissionsIn(thread).has('ManageThreads')) {
        try {
          const chunks = await getMessages<true>(thread, 'infinite');
          const messages = new Collection<string, Message<true>>().concat(...chunks);
          if (messages.size > 1) embed.addFields({ name: 'Discussion transcript', value: await getTranscript(messages) });
        }
        catch (err) { logger.warn(err); }
      }
      const followers = new Set<string>();
      const subscription = message.reactions.cache.get(bell);
      if (subscription) {
        let after: string | undefined;
        while (true) {
          const batch = await subscription.users.fetch({ limit: 100, after });
          for (const subscriber of batch.values()) if (!subscriber.bot) followers.add(subscriber.id);
          if (batch.size < 100) break;
          after = batch.lastKey();
        }
      }
      const authorId = original.author?.url?.match(/\/users\/(\d+)$/)?.[1] ?? original.url?.match(/\/\/a(\d+)a\./)?.[1];
      if (authorId) followers.add(authorId);

      await message.edit({ embeds: [embed] });
      await message.reactions.removeAll().catch(err => logger.warn(err));
      if (thread?.isThread() && guild.members.me?.permissionsIn(thread).has('ManageThreads')) {
        await thread.edit({ archived: true, locked: true }).catch(err => logger.warn(err));
      }
      const link = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('View Suggestion').setURL(message.url),
      );
      await Promise.allSettled([
        ...Array.from(followers, async id => (await client.users.fetch(id)).send({ embeds: [embed], components: [link] })),
        (async () => (await logChannel(guild))?.send({ embeds: [embed], components: [link] }))(),
      ]);
      return `[Suggestion ${decision.toLowerCase()}](${message.url}).`;
    });
    await interaction.editReply(result);
  },
};
