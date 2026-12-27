import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { MessageFlags, SlashCommandBuilder, type AutocompleteInteraction, type ChatInputCommandInteraction, type Client } from 'discord.js';
import { createLogger } from 'winston';
import { help } from '../src/commands/utilities/help';
import { commandHelp } from '../src/util/misc/commandHelp';

let commands: typeof import('../src/lists/cmds').default;
const client = { user: { username: 'Sova', displayAvatarURL: () => 'https://example.org/avatar.png' } } as unknown as Client<true>;

before(async () => {
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  const logger = global.logger;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  global.logger = createLogger({ silent: true });
  try {
    ({ default: commands } = await import('../src/lists/cmds'));
  }
  finally {
    global.logger = logger;
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
});

async function complete(query: string) {
  const results: { name: string; value: string }[][] = [];
  await help.autoComplete!(client, {
    options: { getFocused: () => query },
    async respond(choices: typeof results[number]) { results.push(choices); },
  } as unknown as AutocompleteInteraction);
  assert.equal(results.length, 1);
  return results[0]!;
}

async function lookup(query: string) {
  const replies: string[] = [];
  await help.execute({
    options: { getString: () => query },
    async reply(payload: { content: string; flags: number; allowedMentions: { parse: string[] } }) {
      assert.equal(payload.flags, MessageFlags.Ephemeral);
      assert.deepEqual(payload.allowedMentions.parse, []);
      replies.push(payload.content);
    },
  } as unknown as ChatInputCommandInteraction, client);
  assert.equal(replies.length, 1);
  return replies[0]!;
}

test('the optional command argument completes only built-in names and respects Discord limits', async () => {
  const builder = help.cmd!(new SlashCommandBuilder().setName('help').setDescription(help.description));
  assert.equal(builder.toJSON().options?.[0]?.name, 'command');
  const choices = await complete('');
  assert.equal(choices.length, 25);
  assert.ok(choices.every(choice => commands.has(choice.value) && choice.name === `/${choice.value}`));
  assert.deepEqual(await complete('  /VOI  '), [{ name: '/voicechat', value: 'voicechat' }]);
  assert.deepEqual(await complete('not-a-command'), []);
  assert.equal((await complete('ban'))[0]?.value, 'ban');
});

test('usage comes from required and optional arguments and default permissions', async () => {
  const result = await lookup(' /BAN ');
  assert.match(result, /\/ban <user> \[reason\] \[silent\] \[time\]/);
  assert.match(result, /Temporary ban duration/);
  assert.match(result, /Ban Members/);
  assert.match(result, /servers only/);
});

test('subcommands have their own usage lines and option descriptions', async () => {
  const result = await lookup('voicechat');
  assert.match(result, /\/voicechat create <name> \[limit\]/);
  assert.match(result, /Maximum participants/);
  assert.match(result, /\/voicechat delete/);
  assert.match(result, /\/voicechat add-user <user>/);
});

test('unknown input stays private and is not echoed', async () => {
  const result = await lookup('@everyone');
  assert.match(result, /Unknown built-in command/);
  assert.doesNotMatch(result, /@everyone/);
});

test('all built-in commands fit a single Discord reply', () => {
  for (const [name, command] of commands) {
    const content = commandHelp(command);
    assert.ok(content.includes(`/${name}`), name);
    assert.ok(content.length <= 2000, name);
  }
});

test('help without an argument still opens the private category menu', async () => {
  let menu = '';
  await help.execute({
    options: { getString: () => null },
    async reply(payload: { flags: number[]; components: unknown[] }) {
      assert.ok(payload.flags.includes(MessageFlags.Ephemeral));
      menu = JSON.stringify(payload.components);
      return { createMessageComponentCollector: () => ({ on() {} }) };
    },
  } as unknown as ChatInputCommandInteraction, client);
  assert.match(menu, /help_menu/);
  assert.match(menu, /help command:voicechat/);
});
