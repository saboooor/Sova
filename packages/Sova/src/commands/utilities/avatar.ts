import { MediaGalleryBuilder, ContainerBuilder, MessageFlags } from 'discord.js';
import { Command } from '~/lists/Objects';
import { UserRound } from '~/dict/emoji';
import { UserOption } from '~/commonOptions/someone';
import { getProfileTarget } from '~/util/misc/userinfo';

export const avatar: Command = {
  description: 'Get the avatar of a user',
  defer: true,
  cmd: cmd => cmd.addUserOption(UserOption),
  async execute(interaction) {
    const target = getProfileTarget(interaction);
    const user = await target.user.fetch();
    const member = target.member;
    const serverAvatar = member?.avatarURL({ size: 4096 });
    const gallery = new MediaGalleryBuilder();
    if (member && serverAvatar) gallery.addItems(item =>
      item.setURL(serverAvatar).setDescription(`${member.displayName}'s Server Avatar`),
    );
    gallery.addItems(item =>
      item.setURL(user.displayAvatarURL({ size: 4096 })).setDescription(`${user.username}'s Personal Avatar`),
    );

    const name = member && member.displayName !== user.username ? `${member.displayName} (${user.username})` : user.username;
    const panel = new ContainerBuilder()
      .addTextDisplayComponents(text => text.setContent(`# ${UserRound.getString()} ${name}'s Avatar`))
      .addSeparatorComponents(separator => separator)
      .addMediaGalleryComponents(gallery);
    if (user.accentColor != null) panel.setAccentColor(user.accentColor);

    await interaction.editReply({ components: [panel], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
  },
};
