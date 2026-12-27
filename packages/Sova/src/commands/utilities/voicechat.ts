import { ChannelType, DiscordAPIError, OverwriteType, PermissionFlagsBits, RESTJSONErrorCodes, type OverwriteResolvable } from 'discord.js';
import { and, eq } from 'drizzle-orm';
import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import { db, voiceChats } from '~/util/db/drizzle';
import { categoryId } from '~/util/guild/channels';
import runSerially from '~/util/guild/runSerially';
import { ensureGuildSettings, getGuildSettings } from '~/util/guild/settings';

export const voicechat: Command<'cached'> = {
  description: 'Manage your personal voice channel',
  defer: true,
  flags: ['Ephemeral'],
  botPerms: ['ManageChannels', 'ManageRoles'],
  cmd: cmd => guildOnly(cmd)
    .addSubcommand(sub => sub.setName('create').setDescription('Create a voice channel')
      .addStringOption(option => option.setName('name').setDescription('Channel name').setRequired(true).setMaxLength(100))
      .addIntegerOption(option => option.setName('limit').setDescription('Maximum participants').setMinValue(1).setMaxValue(99)))
    .addSubcommand(sub => sub.setName('delete').setDescription('Delete your voice channel'))
    .addSubcommand(sub => sub.setName('visibility').setDescription('Change the default access to your voice channel')
      .addStringOption(option => option.setName('mode').setDescription('Choose who can see and join by default').setRequired(true)
        .addChoices(
          { name: 'Private by default', value: 'private' },
          { name: 'Use server permissions', value: 'server' },
        )))
    .addSubcommand(sub => sub.setName('add-user').setDescription('Give a member access')
      .addUserOption(option => option.setName('user').setDescription('Member to add').setRequired(true)))
    .addSubcommand(sub => sub.setName('remove-user').setDescription('Remove a member’s access')
      .addUserOption(option => option.setName('user').setDescription('Member to remove').setRequired(true))),
  async execute(interaction) {
    const { guild, user, options } = interaction;
    const subcommand = options.getSubcommand();
    const result = await runSerially(`voice:${guild.id}:${user.id}`, async () => {
      const owner = and(eq(voiceChats.guildId, guild.id), eq(voiceChats.ownerId, user.id));
      const existing = await db.query.voiceChats.findFirst({ where: owner });
      const channel = existing ? await guild.channels.fetch(existing.channelId).catch(err => {
        if (err instanceof DiscordAPIError && err.code === RESTJSONErrorCodes.UnknownChannel) return null;
        throw err;
      }) : undefined;
      if (existing && !channel) await db.delete(voiceChats).where(owner);

      if (subcommand === 'create') {
        if (channel) return `You already have a voice channel at ${channel}.`;
        const config = (await getGuildSettings(guild.id, { fresh: true }))?.VoiceChats;
        await ensureGuildSettings(guild.id);
        const permissionOverwrites: OverwriteResolvable[] = [
          { id: guild.client.user.id, type: OverwriteType.Member, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] },
          { id: user.id, type: OverwriteType.Member, allow: [
            PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.ManageChannels,
            ...[PermissionFlagsBits.MuteMembers, PermissionFlagsBits.DeafenMembers, PermissionFlagsBits.MoveMembers]
              .filter(permission => guild.members.me?.permissions.has(permission)),
          ] },
        ];
        if (!config?.public) permissionOverwrites.push({ id: guild.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] });
        const voice = await guild.channels.create({
          name: options.getString('name', true),
          userLimit: options.getInteger('limit') ?? undefined,
          type: ChannelType.GuildVoice,
          parent: categoryId(guild, config?.categoryId),
          permissionOverwrites,
        });
        try {
          await db.insert(voiceChats).values({ channelId: voice.id, guildId: guild.id, ownerId: user.id });
        }
        catch (err) {
          await voice.delete().catch(logger.warn);
          throw err;
        }
        return `Your voice channel is ready at ${voice}. Use \`/voicechat visibility\` to change default access.`;
      }

      if (channel?.type !== ChannelType.GuildVoice) return 'You do not have a personal voice channel.';
      if (subcommand === 'delete') {
        await channel.delete();
        await db.delete(voiceChats).where(eq(voiceChats.channelId, channel.id));
        return 'Your voice channel was deleted.';
      }

      if (subcommand === 'visibility') {
        const mode = options.getString('mode', true);
        if (mode !== 'private' && mode !== 'server') return 'Choose a valid visibility mode.';
        // Reset only the two permissions changed by private channel creation.
        // Inheriting server rules must not grant access explicitly to everyone.
        const access = mode === 'private' ? false : null;
        await channel.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: access, Connect: access });
        return mode === 'private'
          ? `${channel} is now private by default. Existing role and member exceptions still apply.`
          : `${channel} now uses server permissions by default. Existing role and member exceptions still apply.`;
      }

      const target = options.getMember('user');
      if (!target || target.id === user.id || target.id === guild.client.user.id) return 'Choose another member of this server.';
      const add = subcommand === 'add-user';
      await channel.permissionOverwrites.edit(target, { ViewChannel: add, Connect: add });
      if (add) await target.send(`You were added to ${channel} in **${guild.name}**.`).catch(err => logger.warn(err));
      else if (target.voice.channelId === channel.id) await target.voice.disconnect().catch(err => logger.warn(err));
      return `${target} was ${add ? 'added to' : 'removed from'} ${channel}.`;
    });
    await interaction.editReply({ content: result, allowedMentions: { parse: [] } });
  },
};
