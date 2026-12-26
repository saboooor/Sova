import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ButtonBuilder, ButtonStyle, Collection, ContainerBuilder, EmbedBuilder, type GuildTextBasedChannel, type Message } from 'discord.js';
import getTranscript from '../src/util/messages/getTranscript';
import panelContent from '../src/util/messages/panelContent';
import { sendTicketPanel } from '../src/util/tickets/panels';

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

async function transcript(components: unknown[], content = '') {
  const guild = {
    name: 'Example', id: 'server', iconURL: () => null, members: { fetch: async () => null },
    client: { users: { fetch: async () => ({ username: 'Member' }) } },
  };
  const message = {
    components, content, guild, channel: { guild, id: 'ticket', name: 'ticket-1' },
    id: 'message', createdAt: new Date(), author: { id: 'bot', username: 'Sova', avatarURL: () => null },
    reactions: { cache: new Collection() }, attachments: new Collection(),
  } as unknown as Message<true>;
  let record: { content?: string } | undefined;
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    record = JSON.parse(String(init.body)).logs[0];
    return new Response('https://transcript.luminescent.dev/test');
  }) as typeof fetch;
  await getTranscript(new Collection([[message.id, message]]));
  assert.ok(record);
  return record;
}

test('a button-based ticket keeps its submitted description in the transcript', async () => {
  let components: unknown[] = [];
  const channel = {
    async send(payload: unknown) { components = JSON.parse(JSON.stringify(payload)).components; },
  } as unknown as GuildTextBasedChannel;
  const embed = new EmbedBuilder().setTitle('Ticket Created').setDescription('New ticket')
    .addFields({ name: 'Description', value: 'Please help <@123456789012345678>.' });
  await sendTicketPanel(channel, embed, ['close_ticket', 'voiceticket_create'], 'buttons');
  const record = await transcript(components);
  assert.equal(record.content, '## Ticket Created\nNew ticket\n**Description**\nPlease help **@Member**.');
  assert.doesNotMatch(JSON.stringify(record), /close_ticket|Create Voice Channel/);
});

test('nested sections retain display order without exposing controls or hidden panels', async () => {
  const panel = new ContainerBuilder()
    .addTextDisplayComponents(text => text.setContent('First'))
    .addSectionComponents(section => section
      .addTextDisplayComponents(text => text.setContent('Second'))
      .setButtonAccessory(button => button.setStyle(ButtonStyle.Primary).setCustomId('internal').setLabel('Run')))
    .addTextDisplayComponents(text => text.setContent('Third'));
  const hidden = new ContainerBuilder().setSpoiler(true).addTextDisplayComponents(text => text.setContent('Hidden'));
  const record = await transcript([panel.toJSON(), hidden.toJSON()]);
  assert.equal(record.content, 'First\nSecond\nThird\n[Spoiler]');
  assert.doesNotMatch(JSON.stringify(record), /internal|Run|Hidden/);
});

test('a panel sends its visible text to the transcript formatter in one pass', async () => {
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text => text.setContent('First'),
    text => text.setContent('Second'),
  );
  const message = { components: [panel.toJSON()] } as unknown as Message<true>;
  const calls: string[] = [];
  await panelContent(message, async text => {
    calls.push(text);
    return text;
  });
  assert.deepEqual(calls, ['First\nSecond']);
});

test('standard message text takes precedence and controls alone produce no content', async () => {
  const controls = new ContainerBuilder().addActionRowComponents(row => row.addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Primary).setCustomId('control').setLabel('Click'),
  ));
  assert.equal((await transcript([controls.toJSON()])).content, undefined);
  assert.equal((await transcript([controls.toJSON()], 'Original text')).content, 'Original text');
});
