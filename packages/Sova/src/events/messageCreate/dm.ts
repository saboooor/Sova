import { type AnyThreadChannel, AttachmentBuilder, ChannelType, type Client, ComponentType, ContainerBuilder, type Message, MessageFlags } from 'discord.js';
import runSerially from '~/util/guild/runSerially';
import getMessages from '~/util/messages/getMessages';
import { sendAs } from '~/util/misc/sendAs';

const guildId = '811354612547190794';
const forumId = '1509039866317504666';

const recipients = new WeakMap<AnyThreadChannel, string>();

async function recipientId(thread: AnyThreadChannel) {
  const known = recipients.get(thread);
  if (known) return known;
  const starter = await thread.fetchStarterMessage();
  if (starter?.author.id !== thread.client.user.id) return;
  const container = starter.components[0];
  if (container?.type !== ComponentType.Container) return;
  const recipient = container.components[2];
  if (recipient?.type !== ComponentType.TextDisplay || !/^\d{17,20}$/.test(recipient.content)) return;
  recipients.set(thread, recipient.content);
  return recipient.content;
}

function relayPayload(message: Message) {
  return {
    content: message.content || '\u200b',
    files: message.attachments.map(file => new AttachmentBuilder(file.url, { name: file.name })),
    embeds: message.embeds,
    components: message.components,
    allowedMentions: { parse: [] },
  };
}

function forwardToThread(thread: AnyThreadChannel, message: Message) {
  return sendAs(thread, {
    ...relayPayload(message),
    username: message.author.username,
    avatarURL: message.author.avatarURL() ?? undefined,
  });
}

export default async (client: Client<true>, message: Message) => {
  if (message.author.bot || message.webhookId || message.system) return;
  const { channel, author } = message;
  if (channel.isThread() && channel.parentId === forumId) {
    return runSerially(`dm-reply:${channel.id}`, async () => {
      const id = await recipientId(channel);
      if (!id) return;
      const user = await client.users.fetch(id);
      if (!user.bot) await user.send(relayPayload(message));
    });
  }
  if (channel.type !== ChannelType.DM) return;

  const forum = client.guilds.cache.get(guildId)?.channels.cache.get(forumId);
  if (forum?.type !== ChannelType.GuildForum) return;
  await runSerially(`dm:${author.id}`, async () => {
    const matches = await Promise.all(forum.threads.cache.map(async thread => {
      const id = await recipientId(thread).catch(err => { logger.warn(err); });
      if (id === author.id) return thread;
    }));
    let thread = matches.find(Boolean);

    if (!thread) {
      const created = Math.round(author.createdTimestamp / 1000);
      const userContainer = new ContainerBuilder()
        .addSectionComponents(section => section
          .addTextDisplayComponents(text => text.setContent(`# ${author}`))
          .setThumbnailAccessory(thumbnail => thumbnail.setURL(author.displayAvatarURL())),
        )
        .addTextDisplayComponents(
          text => text.setContent(`Created Account At <t:${created}>\n<t:${created}:R>`),
          text => text.setContent(author.id),
        );
      thread = await forum.threads.create({
        name: author.displayName,
        autoArchiveDuration: 1440,
        message: {
          components: [userContainer],
          flags: MessageFlags.IsComponentsV2,
        },
      });
      recipients.set(thread, author.id);

      // History can include this event and later DMs waiting in the queue.
      // Bot replies and private notifications never belong in the backfill.
      const history = await getMessages(channel, 'infinite').catch(err => {
        logger.warn(err);
        return [];
      });
      for (const chunk of history.reverse()) {
        for (const previous of [...chunk.values()].reverse()) {
          if (previous.author.id !== author.id || previous.system || BigInt(previous.id) >= BigInt(message.id)) continue;
          await forwardToThread(thread, previous).catch(err => logger.warn(err));
        }
      }
    }

    await forwardToThread(thread, message);
  });
};
