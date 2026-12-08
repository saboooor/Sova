import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, EmbedBuilder, MessageFlags, type GuildTextBasedChannel } from 'discord.js';

export const ticketControls = {
  create_ticket: { emoji: '🎫', label: 'Open Ticket', style: ButtonStyle.Primary },
  close_ticket: { emoji: '🔒', label: 'Close Ticket', style: ButtonStyle.Danger },
  voiceticket_create: { emoji: '🔊', label: 'Create Voice Channel', style: ButtonStyle.Secondary },
  reopen_ticket: { emoji: '🔓', label: 'Reopen Ticket', style: ButtonStyle.Primary },
  delete_ticket: { emoji: '⛔', label: 'Delete Ticket', style: ButtonStyle.Danger },
};

export type TicketControl = keyof typeof ticketControls;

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
  if (mode === 'reactions') {
    const message = await channel.send({ embeds: [embed], content, allowedMentions });
    for (const id of controls) await message.react(ticketControls[id].emoji);
    return message;
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(controls.map(id => {
    const { emoji, label, style } = ticketControls[id];
    return new ButtonBuilder().setCustomId(id).setEmoji(emoji).setLabel(label).setStyle(style);
  }));
  const { title, description, fields } = embed.toJSON();
  const panel = new ContainerBuilder();
  if (content) panel.addTextDisplayComponents(text => text.setContent(content));
  if (title) panel.addTextDisplayComponents(text => text.setContent(`## ${title}`));
  if (description) panel.addTextDisplayComponents(text => text.setContent(description));
  for (const field of fields ?? []) {
    panel.addTextDisplayComponents(text => text.setContent(`**${field.name}**\n${field.value}`));
  }
  panel.addActionRowComponents(row);
  return channel.send({ components: [panel], flags: MessageFlags.IsComponentsV2, allowedMentions });
}
