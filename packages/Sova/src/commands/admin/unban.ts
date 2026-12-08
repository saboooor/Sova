import { PermissionFlagsBits } from 'discord.js';
import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import runSerially from '~/util/guild/runSerially';
import { banKey, clearTemporaryBan, isUnknownBan, moderationLog } from '~/util/moderation/bans';

export const unban: Command<'cached'> = {
  description: 'Unban someone from this server',
  defer: true,
  flags: ['Ephemeral'],
  botPerms: ['BanMembers'],
  cmd: cmd => guildOnly(cmd, PermissionFlagsBits.BanMembers)
    .addStringOption(option => option.setName('user').setDescription('The user to unban').setRequired(true).setAutocomplete(true)),
  async autoComplete(_client, interaction) {
    if (!interaction.memberPermissions?.has('BanMembers')) return;
    const query = interaction.options.getFocused().toLowerCase();
    const bans = await interaction.guild.bans.fetch({ limit: 1000 });
    await interaction.respond(bans.filter(({ user }) => user.username.toLowerCase().includes(query) || user.id.startsWith(query))
      .first(25).map(({ user }) => ({ name: user.username, value: user.id })));
  },
  async execute(interaction) {
    const { guild, member } = interaction;
    if (!member.permissions.has('BanMembers')) {
      await interaction.editReply('You need the Ban Members permission.');
      return;
    }
    const id = interaction.options.getString('user', true).match(/^(?:<@!?)?(\d{17,20})>?$/)?.[1];
    if (!id) {
      await interaction.editReply('Choose a banned user or enter their Discord ID.');
      return;
    }
    const user = await runSerially(banKey(guild.id, id), async () => {
      const unbanned = await guild.bans.remove(id, `Unbanned by ${member.user.tag}`).catch(err => {
        if (!isUnknownBan(err)) throw err;
        return null;
      });
      await clearTemporaryBan(guild.id, id);
      return unbanned;
    });
    if (!user) {
      await interaction.editReply('That user is already unbanned.');
      return;
    }
    await user.send(`You were unbanned from **${guild.name}**.`).catch(err => logger.warn(err));
    await interaction.editReply(`Unbanned **${user.username}**.`);
    await moderationLog(guild, `${member} unbanned ${user}.`);
  },
};
