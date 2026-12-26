import { ButtonStyle, type CommandInteraction, type ModalSubmitInteraction, type ButtonInteraction, Message, type StringSelectMenuInteraction, ContainerBuilder, MessageFlags } from 'discord.js';

type ErrorTarget = Message | CommandInteraction | ModalSubmitInteraction | ButtonInteraction | StringSelectMenuInteraction;

export async function errorFunc(err: unknown, target: ErrorTarget, userError?: boolean) {
  const validation = userError && typeof err === 'string';
  if (!validation) {
    const detail = err instanceof Error ? err.stack ?? err.message : String(err);
    logger.error(`[${target.id}] ${detail}`);
  }

  const container = new ContainerBuilder()
    .setAccentColor(userError ? 0xe7a83c : 0xE74C3C)
    .addSectionComponents(section => section
      .addTextDisplayComponents(text =>
        text.setContent(userError ? '## Invalid command usage' : '## Something went wrong'),
      )
      .setButtonAccessory(btn => btn
        .setStyle(ButtonStyle.Link)
        .setLabel('Support Server')
        .setURL('https://sova.fyi/discord'),
      ),
    )
    .addSeparatorComponents(separator => separator)
    .addTextDisplayComponents(text => text.setContent(validation
      ? err.slice(0, 1500) || 'Check the command options and try again.'
      : `I couldn't complete that action. If this keeps happening, contact support with reference \`${target.id}\`.`),
    );
  const payload = { components: [container], allowedMentions: { parse: [], repliedUser: false } };

  // Acknowledge the user before contacting support. A deferred component update
  // belongs to the original message and must never replace it with an error.
  try {
    if (target instanceof Message) {
      return await target.reply({ ...payload, flags: MessageFlags.IsComponentsV2 });
    }
    if (target.deferred && !target.replied && target.ephemeral !== null) {
      return await target.editReply({ ...payload, flags: MessageFlags.IsComponentsV2 });
    }
    const flags = [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] as const;
    if (target.deferred || target.replied) return await target.followUp({ ...payload, flags });
    return await target.reply({ ...payload, flags });
  }
  catch (replyError) {
    logger.warn(replyError);
    if (target instanceof Message && target.channel?.isSendable()) {
      await target.channel.send({ ...payload, flags: MessageFlags.IsComponentsV2 }).catch(err => logger.warn(err));
    }
  }
  finally {
    if (!userError) {
      const channel = target.client.guilds.cache.get('811354612547190794')?.channels.cache.get('830013224753561630');
      if (channel?.isSendable()) {
        await channel.send({
          content: `Sova could not complete an action. Check the bot log for reference \`${target.id}\`.`,
          allowedMentions: { parse: [] },
        }).catch(err => logger.warn(err));
      }
    }
  }
}
