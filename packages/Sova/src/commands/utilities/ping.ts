import { ButtonStyle, ComponentType, ButtonInteraction, ContainerBuilder, MessageFlags, TextDisplayBuilder } from 'discord.js';
import { RefreshCw } from '~/dict/emoji';
import { Command } from '~/lists/Objects';
import pong from '~/dict/pong.json';

export const ping: Command = {
  description: 'Pong!',
  cooldown: 10,
  async execute(interaction, client) {
    try {
      const latency = (timestamp: number) =>
        `**Message Latency** ${Date.now() - timestamp}ms\n**API Latency** ${client.ws.ping}ms`;
      let index = 0;
      const title = new TextDisplayBuilder().setContent(`# ${pong[index]}`);
      const details = new TextDisplayBuilder().setContent(latency(interaction.createdTimestamp));
      const panel = new ContainerBuilder()
        .setAccentColor(0x5865F2)
        .addSectionComponents(section => section
          .addTextDisplayComponents(title)
          .setButtonAccessory(btn => btn
            .setCustomId('ping_again')
            .setEmoji({ id: RefreshCw.id })
            .setLabel('Refresh')
            .setStyle(ButtonStyle.Secondary),
          ),
        )
        .addSeparatorComponents(separator => separator)
        .addTextDisplayComponents(details);

      const pingmsg = await interaction.reply({
        components: [panel],
        flags: MessageFlags.IsComponentsV2,
      });

      const filter = (i: ButtonInteraction) => i.customId === 'ping_again';
      const collector = pingmsg.createMessageComponentCollector<ComponentType.Button>({ filter, time: 30000 });
      let edits = Promise.resolve();
      collector.on('collect', button => {
        // Acknowledge immediately, but apply samples in click order before removing the button.
        const sample = latency(button.createdTimestamp);
        const acknowledged = button.deferUpdate().then(() => true).catch(err => {
          logger.warn(err);
          return false;
        });
        edits = edits.then(async () => {
          if (!await acknowledged) return;
          index = (index + 1) % pong.length;
          title.setContent(`# ${pong[index]}`);
          details.setContent(sample);
          await button.editReply({ components: [panel] });
        }).catch(err => { logger.warn(err); });
        return edits;
      });

      collector.on('end', async () => {
        await edits;
        panel.spliceComponents(0, 1, title);
        await interaction.editReply({ components: [panel] }).catch(err => logger.warn(err));
      });
    }
    catch (err) { error(err, interaction); }
  },
};