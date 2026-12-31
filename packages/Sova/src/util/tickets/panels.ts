import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, EmbedBuilder, MessageFlags, type GuildTextBasedChannel } from 'discord.js';

export const ticketControls = {
  create_ticket: { emoji: '🎫', label: 'Open Ticket', style: ButtonStyle.Primary },
  close_ticket: { emoji: '🔒', label: 'Close Ticket', style: ButtonStyle.Danger },
  voiceticket_create: { emoji: '🔊', label: 'Create Voice Channel', style: ButtonStyle.Secondary },
  reopen_ticket: { emoji: '🔓', label: 'Reopen Ticket', style: ButtonStyle.Primary },
  delete_ticket: { emoji: '⛔', label: 'Delete Ticket', style: ButtonStyle.Danger },
};

export type TicketControl = keyof typeof ticketControls;

export function ticketUploadsEnabled(value?: boolean) {
  // Preserve legacy servers, but do not turn an invalid setting into consent.
  return value === undefined || value === true;
}

export function transcriptNotice(uploads?: boolean) {
  return ticketUploadsEnabled(uploads)
    ? 'If transcript uploads are enabled at close, Sova sends this conversation to transcript.luminescent.dev and shares a link with participants and staff.'
    : 'Ticket transcript uploads are off. Sova checks this setting again when the ticket closes.';
}

export async function sendTicketPanel(
  channel: GuildTextBasedChannel,
  embed: EmbedBuilder,
  controls: TicketControl[],
  mode?: 'buttons' | 'reactions',
  notification?: { userId: string; mention?: string },
) {
  const mention = notification?.mention;
  const announce = mention === 'everyone' || mention === 'here';
  const ping = announce ? ` @${mention}` : mention ? ` <@&${mention}>` : '';
  const content = notification ? `<@${notification.userId}>${ping}` : undefined;
  const allowedMentions = {
    parse: announce ? ['everyone' as const] : [],
    users: notification ? [notification.userId] : [],
    roles: mention && !announce ? [mention] : [],
  };
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(controls.map(id => {
    const { emoji, label, style } = ticketControls[id];
    return new ButtonBuilder().setCustomId(id).setEmoji(emoji).setLabel(label).setStyle(style);
  }));
  // A registered ticket must survive a missing permission or an unavailable panel.
  const unavailable = (err: unknown) => {
    logger.warn(err);
    return null;
  };
  if (mode === 'reactions') {
    const message = await channel.send({ embeds: [embed], content, allowedMentions }).catch(unavailable);
    if (!message) return null;
    try {
      for (const id of controls) await message.react(ticketControls[id].emoji);
      return message;
    }
    catch (err) {
      logger.warn(err);
      // Keep the original embed and mentions. Editing only the controls avoids a second ping.
      return message.edit({ components: [row], allowedMentions: { parse: [] } }).catch(unavailable);
    }
  }

  const { title, description, fields } = embed.toJSON();
  const panel = new ContainerBuilder();
  if (content) panel.addTextDisplayComponents(text => text.setContent(content));
  if (title) panel.addTextDisplayComponents(text => text.setContent(`## ${title}`));
  if (description) panel.addTextDisplayComponents(text => text.setContent(description));
  for (const field of fields ?? []) {
    panel.addTextDisplayComponents(text => text.setContent(`**${field.name}**\n${field.value}`));
  }
  panel.addActionRowComponents(row);
  return channel.send({ components: [panel], flags: MessageFlags.IsComponentsV2, allowedMentions }).catch(unavailable);
}
