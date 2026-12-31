import { and, eq } from 'drizzle-orm';
import { ChannelType, MessageFlags, type Client, type Interaction } from 'discord.js';
import { customCommands, db } from '~/util/db/drizzle';
import { categoryId, textChannel } from '~/util/guild/channels';

export default async (_client: Client, interaction: Interaction) => {
  if (!interaction.isChatInputCommand() || !interaction.inCachedGuild() || interaction.commandGuildId !== interaction.guildId) return;

  const { guild, member, commandName } = interaction;
  try {
    const command = await db.query.customCommands.findFirst({
      where: and(eq(customCommands.guildId, guild.id), eq(customCommands.name, commandName)),
    });
    if (!command) {
      await interaction.reply({ content: 'This custom command is unavailable.', flags: MessageFlags.Ephemeral });
      return;
    }

    // Previously saved commands can request a private channel post. Check all actions before any side effects.
    if (command.actions.some(action => action.type === 1 && action.ephemeral && action.channelId)) {
      await interaction.reply({
        content: 'This command tries to send a private reply to a channel. Ask a server manager to update it.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const firstReply = command.actions.find(action => action.type === 1 && !action.channelId);
    await interaction.deferReply({ flags: firstReply?.type === 1 && !firstReply.ephemeral ? undefined : MessageFlags.Ephemeral });
    let replied = false;
    for (const action of command.actions) {
      switch (action.type) {
      case 1: {
        const payload = { content: action.content || undefined, embeds: action.embeds, allowedMentions: { parse: [] as [] } };
        if (action.channelId) {
          const channel = action.channelId === 'sameChannel' ? interaction.channel : textChannel(guild, action.channelId);
          if (!channel?.isSendable()) throw new Error('The configured channel is unavailable.');
          await channel.send(payload);
        }
        else if (replied) {
          await interaction.followUp({ ...payload, flags: action.ephemeral ? MessageFlags.Ephemeral : undefined });
        }
        else {
          await interaction.editReply(payload);
          replied = true;
        }
        break;
      }
      case 2:
        await sleep(action.ms);
        break;
      case 3: {
        const channel = guild.channels.cache.get(action.channelId);
        if (!channel || channel.isThread() || !channel.manageable) throw new Error('The configured channel cannot be edited.');
        const parent = categoryId(guild, action.parentId ?? undefined);
        if (action.parentId && !parent) throw new Error('The configured category is unavailable.');
        const canSetTopic = channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement
          || channel.type === ChannelType.GuildForum || channel.type === ChannelType.GuildMedia;
        await channel.edit({ name: action.name, topic: canSetTopic ? action.topic : undefined, parent: action.parentId === null ? null : parent });
        break;
      }
      case 4: {
        const role = guild.roles.cache.get(action.roleId);
        if (!role?.editable || role.id === guild.id) throw new Error('The configured role cannot be managed.');
        if (action.add || (action.toggle && !member.roles.cache.has(role.id))) await member.roles.add(role);
        else if (action.remove || action.toggle) await member.roles.remove(role);
        if (action.name || action.color !== undefined || action.hoist !== undefined) {
          await role.edit({ name: action.name, colors: action.color === undefined ? undefined : { primaryColor: action.color }, hoist: action.hoist });
        }
        break;
      }
      }
    }
    if (!replied) await interaction.editReply('Done.');
  }
  catch (err) {
    await error(err, interaction);
  }
};
