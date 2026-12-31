import { ButtonInteraction, type ChatInputCommandInteraction, ContainerBuilder, ContextMenuCommandInteraction, GuildMember, MessageFlags, CommandInteraction, User } from 'discord.js';
import convertTime from '~/util/music/convert';
import progressbar from '~/util/music/progressbar';
import { UserRound } from '~/dict/emoji';

export function getProfileTarget(interaction: ChatInputCommandInteraction) {
  const selected = interaction.options.getUser('user');
  const user = selected ?? interaction.user;
  const member = selected ? interaction.options.getMember('user') : interaction.member;
  return { user, member: member instanceof GuildMember && member.id === user.id ? member : null };
}

function profileDate(timestamp: number | null) {
  if (timestamp == null || !Number.isFinite(timestamp)) return 'Unknown';
  const seconds = Math.round(timestamp / 1000);
  return `<t:${seconds}>\n<t:${seconds}:R>`;
}

function omitted(count: number) {
  return count ? ` (+${count} more)` : '';
}

function roleSummary(roles: string[], limit: number) {
  let text = '';
  for (const [index, role] of roles.entries()) {
    const next = text ? `${text}, ${role}` : role;
    const left = roles.length - index - 1;
    if (next.length + omitted(left).length > limit) return text + omitted(left + 1);
    text = next;
  }
  return text || 'None';
}

export async function getUserInfo(user: User, interaction: ButtonInteraction | CommandInteraction | ContextMenuCommandInteraction, member?: GuildMember | null) {
  user = await user.fetch();

  const activities = (member?.presence?.activities ?? []).map(activity => {
    if (activity.name === 'Custom Status') {
      return { content: `**${activity.name}:**\n${activity.emoji ?? ''} ${activity.state ?? ''}` };
    }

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

    return {
      content: activitystack.join(''),
      imageUrl: activity.assets?.largeImageURL() ?? activity.assets?.smallImageURL(),
    };
  });

  const name = member?.displayName && member.displayName !== user.username ? `${member.displayName} (${user.username})` : user.username;
  const header = `# ${UserRound.getString()} ${name}\n${user}\n-# ${member?.presence?.status ?? 'offline'}\n**Created Account**\n${profileDate(user.createdTimestamp)}`;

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
      .addTextDisplayComponents(text => text.setContent(header))
      .setThumbnailAccessory(thumbnail => thumbnail
        .setURL(
          member?.avatarURL({ size: 4096 }) ?? user.displayAvatarURL({ size: 4096 }),
        ),
      ),
    );

  if (user.accentColor != null) UserInfoContainer.setAccentColor(user.accentColor);

  if (member) {
    const roles = [...member.roles.cache.values()].sort((a, b) => b.rawPosition - a.rawPosition).map(String);
    const roleHeading = '**Roles**\n';
    const joined = `\n**Joined Server**\n${profileDate(member.joinedTimestamp)}`;
    // Discord counts every text display in the same 4,000-character budget.
    let remaining = 4000 - header.length - roleHeading.length - joined.length;
    if (activities.length) {
      const roleSpace = roles.length ? roles[0]!.length + omitted(roles.length - 1).length : 'None'.length;
      const heading = '## Activities';
      // Keep the dashboard’s ten-child container limit. Two separators and
      // the activity and membership text displays still need space.
      const slots = 10 - UserInfoContainer.components.length - 4;
      const visible: typeof activities = [];
      for (const activity of activities) {
        if (visible.length >= slots) break;
        const suffix = omitted(activities.length - visible.length - 1);
        if (activity.content.length + heading.length + suffix.length + roleSpace > remaining) continue;
        visible.push(activity);
        remaining -= activity.content.length;
      }
      const title = heading + omitted(activities.length - visible.length);
      remaining -= title.length;
      UserInfoContainer
        .addSeparatorComponents(separator => separator)
        .addTextDisplayComponents(text => text.setContent(title));
      for (const { content, imageUrl } of visible) {
        if (imageUrl) UserInfoContainer.addSectionComponents(section => section
          .addTextDisplayComponents(text => text.setContent(content))
          .setThumbnailAccessory(thumbnail => thumbnail.setURL(imageUrl)),
        );
        else UserInfoContainer.addTextDisplayComponents(text => text.setContent(content));
      }
    }
    UserInfoContainer
      .addSeparatorComponents(separator => separator)
      .addTextDisplayComponents(text => text.setContent(roleHeading + roleSummary(roles, remaining) + joined));
  }
  await interaction.editReply({ components: [UserInfoContainer], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
};
