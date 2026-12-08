import { ButtonStyle, CommandInteraction, ModalSubmitInteraction, ButtonInteraction, Message, StringSelectMenuInteraction, AttachmentBuilder, ContainerBuilder, MessageFlags } from 'discord.js';
import { existsSync, readFileSync } from 'fs';
import { logDate } from './runtime';

export async function errorFunc(err: any, messageOrInteraction: Message | CommandInteraction | ModalSubmitInteraction | ButtonInteraction | StringSelectMenuInteraction, userError?: boolean) {
  logger.error(err);

  const client = messageOrInteraction.client;

  // Create error message container
  const ErrorContainer = new ContainerBuilder()
    .setAccentColor(userError ? 0xe7a83c : 0xE74C3C)
    .addSectionComponents((section) => section
      .addTextDisplayComponents((textDisplay) =>
        textDisplay.setContent(userError ? '## Invalid command usage' : '## An error has occured!'),
      )
      .setButtonAccessory((btn) => btn
        .setStyle(ButtonStyle.Link)
        .setLabel('Support Server')
        .setURL('https://sova.fyi/discord'),
      ),
    )
    .addSeparatorComponents((separator) => separator)
    .addTextDisplayComponents((textDisplay) =>
      textDisplay.setContent(`\`\`\`\n${String(err).slice(0, 1500)}\n\`\`\``),
    );

  // log error in support server if it's not a user error
  if (!userError) {
    ErrorContainer
      .addSeparatorComponents((separator) => separator)
      .addTextDisplayComponents((textDisplay) =>
        textDisplay.setContent('This was most likely an error on our end. Please report this at the Sova Support Discord Server.'),
      );
    const channel = client.guilds.cache.get('811354612547190794')?.channels.cache.get('830013224753561630');
    if (channel?.isSendable()) {
      const file = `./logs/${logDate}.log`;
      const files = existsSync(file) ? [new AttachmentBuilder(readFileSync(file), { name: `${logDate}.log` })] : [];
      await channel.send({ files, components: [ErrorContainer], flags: MessageFlags.IsComponentsV2 }).catch(err => logger.warn(err));
    }
  }

  // send error message, if that fails, send it in the channel, if that also fails, log it
  try {
    if (messageOrInteraction instanceof Message) {
      return await messageOrInteraction.reply({ components: [ErrorContainer], flags: MessageFlags.IsComponentsV2 });
    }
    else {
      if (messageOrInteraction.deferred || messageOrInteraction.replied) {
        return await messageOrInteraction.followUp({ components: [ErrorContainer], flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] });
      }
      else {
        return await messageOrInteraction.reply({ components: [ErrorContainer], flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] });
      }
    }
  }
  catch (err_1) {
    logger.warn(err_1);
    if (messageOrInteraction instanceof Message && messageOrInteraction.channel.isSendable())
      messageOrInteraction.channel.send({ components: [ErrorContainer], flags: MessageFlags.IsComponentsV2 }).catch(err_2 => logger.warn(err_2));
  }
};