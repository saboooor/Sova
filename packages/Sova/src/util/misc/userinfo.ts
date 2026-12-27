import { ButtonInteraction, type ChatInputCommandInteraction, ContainerBuilder, ContextMenuCommandInteraction, GuildMember, MessageFlags, SectionBuilder, CommandInteraction, User } from 'discord.js';
import convertTime from '~/util/music/convert';
import progressbar from '~/util/music/progressbar';
import { UserRound } from '~/dict/emoji';

export function getProfileTarget(interaction: ChatInputCommandInteraction) {
  const selected = interaction.options.getUser('user');
  const user = selected ?? interaction.user;
  const member = selected ? interaction.options.getMember('user') : interaction.member;
  return { user, member: member instanceof GuildMember && member.id === user.id ? member : null };
}

export async function getUserInfo(user: User, interaction: ButtonInteraction | CommandInteraction | ContextMenuCommandInteraction, member?: GuildMember | null) {
  user = await user.fetch();

  const roles = member ? Array.from(member.roles.cache).sort(function(a, b) {
    if (b[1].rawPosition < a[1].rawPosition) return -1;
    if (b[1].rawPosition > a[1].rawPosition) return 1;
    return 0;
  }) : null;
  const roleslist = roles?.map(role => { return `${role[1]}`; });

  const activities = member?.presence ? member.presence.activities : null;
  const activitieslist = activities?.map(activity => {
    if (activity.name == 'Custom Status') return `**${activity.name}:**\n${activity.emoji ? activity.emoji : ''} ${activity.state ? activity.state : ''}`;

    const activitystack = [`**${activity.name}**`];
    if (activity.details) activitystack.push(`\n${activity.details}`);
    if (activity.state) activitystack.push(`\n${activity.state}`);
    const start = activity.timestamps?.start?.getTime();
    const end = activity.timestamps?.end?.getTime();
    if (start != null && end != null && end > start) {
      const total = end - start;
      const current = Math.min(total, Math.max(0, Date.now() - start));
      activitystack.push(`\n\`${convertTime(current)} ${progressbar(total, current, 10, '▬', '🔘')} ${convertTime(total)}\``);
    }
    else if (start != null && Number.isFinite(start)) {
      activitystack.push(`\n-# Started <t:${Math.round(start / 1000)}:R>`);
    }
    else if (end != null && Number.isFinite(end)) {
      activitystack.push(`\n-# Ends <t:${Math.round(end / 1000)}:R>`);
    }
    else if (activity.createdTimestamp) {
      activitystack.push(`\n-# Created <t:${Math.round(activity.createdTimestamp / 1000)}:R>`);
    }

    const imageUrl = activity.assets?.largeImageURL()
          ?? activity.assets?.smallImageURL();

    if (imageUrl) return new SectionBuilder()
      .addTextDisplayComponents(textDisplay => textDisplay
        .setContent(activitystack.join('')),
      )
      .setThumbnailAccessory(thumbnail => thumbnail
        .setURL(imageUrl),
      );
    else return activitystack.join('');
  });

  const name = `${member?.displayName && member.displayName != user.username ? `${member.displayName} (${member.user.username})` : user.username}`;

  const UserInfoContainer = new ContainerBuilder();

  const bannerUrl = user.bannerURL({ size: 4096 });
  if (bannerUrl) UserInfoContainer
    .addMediaGalleryComponents(gallery => gallery
      .addItems(item => item
        .setURL(bannerUrl)
        .setDescription(`${name}'s Banner`),
      ),
    );

  UserInfoContainer
    .addSectionComponents(section => section
      .addTextDisplayComponents(textDisplay => textDisplay
        .setContent(`# ${UserRound.getString()} ${name}\n${
          user
        }\n-# ${member?.presence ? member.presence.status : 'offline'}\n${
          `**Created Account**\n<t:${Math.round(user.createdTimestamp / 1000)}>\n<t:${Math.round(user.createdTimestamp / 1000)}:R>`
        }`),
      )
      .setThumbnailAccessory(thumbnail => thumbnail
        .setURL(
          member?.avatarURL({ size: 4096 }) ?? user.displayAvatarURL({ size: 4096 }),
        ),
      ),
    );

  if (user.accentColor != null) UserInfoContainer.setAccentColor(user.accentColor);

  if (activitieslist?.length) {
    UserInfoContainer
      .addSeparatorComponents(separator => separator)
      .addTextDisplayComponents(textDisplay => textDisplay
        .setContent('## Activities'),
      );
    activitieslist.forEach(activity => {
      if (activity instanceof SectionBuilder) return UserInfoContainer.addSectionComponents(activity);
      else return UserInfoContainer.addTextDisplayComponents(textDisplay => textDisplay.setContent(activity));
    });
  }
  if (member) {
    UserInfoContainer
      .addSeparatorComponents(separator => separator)
      .addTextDisplayComponents(textDisplay => textDisplay
        .setContent(`**Roles**\n${
              roleslist!.join(', ')
        }\n**Joined Server**\n<t:${
          Math.round((member.joinedTimestamp ?? 0) / 1000)
        }>\n<t:${
          Math.round((member.joinedTimestamp ?? 0) / 1000)
        }:R>`),
      );
  }
  await interaction.editReply({ components: [UserInfoContainer], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
};