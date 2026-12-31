import { type ChatInputCommandInteraction, ContainerBuilder, type GuildMember, MessageFlags, type StringSelectMenuInteraction } from 'discord.js';
import actions from '~/dict/actions.json';

export default async function action(
  interaction: StringSelectMenuInteraction | ChatInputCommandInteraction,
  type: keyof typeof actions,
  target?: string | GuildMember,
) {
  // A role mention or free-form text containing digits must not become a user mention.
  const input = typeof target === 'string' ? target.trim() : '';
  const id = /^<@!?(\d{17,20})>$/.exec(input)?.[1] ?? /^\d{17,20}$/.exec(input)?.[0];
  const user = id ? interaction.guild?.members.cache.get(id) ?? interaction.client.users.cache.get(id)
    : typeof target === 'object' ? target : undefined;

  const { plural, footer, gifs } = actions[type];
  const gif = gifs[Math.floor(Math.random() * gifs.length)]!;
  const panel = new ContainerBuilder()
    .addSectionComponents(section => section
      .addTextDisplayComponents(
        text => text.setContent(`# ${interaction.user} ${plural} ${user ?? target ?? 'you'}`),
        text => text.setContent(footer),
      )
      .setThumbnailAccessory(thumb => thumb.setURL(gif)),
    );

  await interaction.reply({
    components: [panel],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: user ? { users: [user.id] } : { parse: [] },
  });
}
