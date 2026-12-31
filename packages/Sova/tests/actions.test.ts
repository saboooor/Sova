import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Client, ComponentType, InteractionType, Message, MessageFlags, type ChatInputCommandInteraction,
  type ContextMenuCommandInteraction, type GuildMember,
} from 'discord.js';
import { act } from '../src/commands/actions/act';
import { context } from '../src/context/userAction';
import actions from '../src/dict/actions.json';

const caller = { id: '111111111111111111', toString: () => '<@111111111111111111>' };
const target = { id: '222222222222222222', displayName: 'Someone', toString: () => '<@222222222222222222>' } as unknown as GuildMember;
type Payload = { flags?: MessageFlags; content?: string; components?: unknown[]; allowedMentions?: { parse?: string[]; users?: string[] } };

async function start(failDelivery = false) {
  const client = new Client({ intents: [] });
  const prompts: Payload[] = [];
  const updates: Payload[] = [];
  const replies: Payload[] = [];
  const collectors: ReturnType<Message['createMessageComponentCollector']>[] = [];
  let deleted = 0;
  const message = {
    id: 'menu', guildId: 'guild', channelId: 'channel', client,
    awaitMessageComponent: Message.prototype.awaitMessageComponent,
    createMessageComponentCollector(options: object) {
      const collector = Message.prototype.createMessageComponentCollector.call(this, options);
      collectors.push(collector);
      return collector;
    },
  };
  const interaction = {
    user: caller, client,
    async reply(payload: Payload) {
      prompts.push(payload);
      return { resource: { message } };
    },
    async editReply(payload: Payload) { updates.push(payload); },
    async deleteReply() { deleted++; },
  } as unknown as ContextMenuCommandInteraction<'cached'>;
  const finished = context.execute(interaction, client as Client<true>, target);
  await new Promise(resolve => setImmediate(resolve));

  const click = async (value: string | null, user = caller, messageId = message.id) => {
    const button = value === null;
    const input = {
      id: 'click', type: InteractionType.MessageComponent, user, client,
      message: { id: messageId }, channelId: message.channelId, guildId: message.guildId,
      customId: button ? 'cancel' : 'action', values: button ? undefined : [value],
      componentType: button ? ComponentType.Button : ComponentType.StringSelect,
      isButton: () => button, isStringSelectMenu: () => !button,
      async update(payload: Payload) { updates.push(payload); },
      async reply(payload: Payload) {
        if (failDelivery) throw new Error('Discord unavailable');
        replies.push(payload);
      },
    };
    await Promise.all(collectors.filter(collector => !collector.ended).map(collector => collector.handleCollect(input)));
  };
  return { prompts, replies, updates, collectors, finished, click, deleted: () => deleted };
}

test('the private user menu lists every action and a single Cancel closes it without posting', async () => {
  const { prompts, replies, updates, collectors, finished, click } = await start();
  assert.equal(prompts[0]?.flags, MessageFlags.Ephemeral);
  assert.match(prompts[0]!.content!, /channel/);
  for (const key of Object.keys(actions)) assert.ok(JSON.stringify(prompts).includes(`action_${key}`), key);
  assert.equal(collectors.length, 1);
  await click(null);
  await finished;
  assert.deepEqual(updates[0]?.components, []);
  assert.match(updates[0]!.content!, /cancel/i);
  assert.equal(replies.length, 0);
  assert.ok(collectors[0]?.ended);
});

test('only the caller and the original menu can post one action, even on simultaneous clicks', async () => {
  const { replies, collectors, finished, click, deleted } = await start();
  await click('action_hug', { id: 'stranger' });
  await click(null, caller, 'other-menu');
  assert.ok(!collectors[0]?.ended);
  await Promise.all([click('action_hug'), click('action_bite')]);
  await finished;
  assert.equal(replies.length, 1);
  assert.equal(replies[0]?.flags, MessageFlags.IsComponentsV2);
  assert.ok(JSON.stringify(replies[0]).includes(`${caller} hugs ${target}`));
  assert.deepEqual(replies[0]?.allowedMentions, { users: [target.id] });
  assert.equal(deleted(), 1);
});

test('expired menus and invalid options clear the controls without posting', async () => {
  for (const value of ['timeout', 'action_constructor', 'action_hug_extra']) {
    const { replies, updates, collectors, finished, click } = await start();
    if (value === 'timeout') collectors[0]!.stop('time');
    else await click(value);
    await finished;
    assert.deepEqual(updates[0]?.components, []);
    assert.equal(replies.length, 0);
  }
});

test('a failed post reports the error on the choice and closes the private prompt', async () => {
  const { click, finished, deleted, replies } = await start(true);
  const original = global.error;
  const reports: string[] = [];
  try {
    global.error = async (err, input) => {
      reports.push(`${input.id} ${err}`);
      return undefined;
    };
    await click('action_hug');
    await finished;
    assert.deepEqual(reports, ['click Error: Discord unavailable']);
    assert.equal(replies.length, 0);
    assert.equal(deleted(), 1);
  }
  finally { global.error = original; }
});

function slash(targetText: string, reply: (payload: Payload) => Promise<void>) {
  const interaction = {
    user: caller, client: { users: { cache: new Map([[target.id, target]]) } },
    commandName: 'hug', options: { getString: () => targetText }, reply,
  } as unknown as ChatInputCommandInteraction;
  return act.execute(interaction, {} as Client<true>);
}

test('free text stays literal and only an explicit member target can trigger a notification', async () => {
  const text = `@everyone and <@&${target.id}>`;
  const replies: Payload[] = [];
  for (const value of [text, target.id, `<@!${target.id}>`]) {
    await slash(value, async payload => { replies.push(payload); });
  }
  assert.ok(JSON.stringify(replies[0]).includes(text));
  assert.deepEqual(replies[0]?.allowedMentions, { parse: [] });
  for (const result of replies.slice(1)) {
    assert.ok(JSON.stringify(result).includes(`${caller} hugs ${target}`));
    assert.deepEqual(result.allowedMentions, { users: [target.id] });
  }
});

test('slash actions wait for Discord and propagate failed replies to the command handler', async () => {
  const sent = Promise.withResolvers<void>();
  let complete = false;
  const action = Promise.resolve(slash('you', () => sent.promise)).then(() => { complete = true; });
  await new Promise(resolve => setImmediate(resolve));
  const premature = complete;
  sent.resolve();
  await action;
  assert.equal(premature, false);
  await assert.rejects(async () => slash('you', async () => { throw new Error('offline'); }), /offline/);
});
