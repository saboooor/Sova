import { ButtonBuilder, type ButtonInteraction, ButtonStyle, ContainerBuilder, MessageFlags, type User } from 'discord.js';
import { RefreshCw } from '~/dict/emoji';
import type { Button } from '~/lists/Objects';

type StartGame = (first: User, second: User, interaction: ButtonInteraction<'cached'>) => Promise<void>;
const starting = new Set<string>();

export default function rematch(command: string, title: string, start: StartGame): Button<'cached'> {
  return {
    async execute(interaction, _, args) {
      if (!interaction.isButton()) return;
      const [first, second] = args ?? [];
      const { user, message } = interaction;
      if (!first || !second || (first !== user.id && second !== user.id)) {
        await interaction.reply({ content: `Only the original players can restart this game. Start a new one with /${command}.`, flags: MessageFlags.Ephemeral });
        return;
      }
      if (starting.has(message.id)) {
        await interaction.reply({ content: 'A rematch is already starting.', flags: MessageFlags.Ephemeral });
        return;
      }

      starting.add(message.id);
      try {
        await interaction.deferUpdate();
        const otherId = first === user.id ? second : first;
        const member = await interaction.guild.members.fetch(otherId).catch(() => null);
        if (!member) {
          await interaction.followUp({ content: 'I could not find the other player in this server.', flags: MessageFlags.Ephemeral });
          return;
        }
        const opponent = member.user;
        if (first === user.id) await start(user, opponent, interaction);
        else await start(opponent, user, interaction);

        if (opponent.bot || opponent.id === user.id) return;
        const invitation = new ContainerBuilder()
          .addSectionComponents(section => section
            .addTextDisplayComponents(
              text => text.setContent(`# ${title}`),
              text => text.setContent(`${user} wants to play again!`),
            )
            .setThumbnailAccessory(thumb => thumb.setURL(user.displayAvatarURL())),
          )
          .addActionRowComponents(row => row.addComponents(new ButtonBuilder()
            .setURL(message.url)
            .setEmoji({ id: RefreshCw.id })
            .setLabel(`Play ${title}`)
            .setStyle(ButtonStyle.Link),
          ));
        await opponent.send({ components: [invitation], flags: MessageFlags.IsComponentsV2 })
          .catch(() => interaction.followUp({ content: 'The game started, but I could not send your opponent a DM.', flags: MessageFlags.Ephemeral }));
      }
      finally {
        starting.delete(message.id);
      }
    },
  };
}
