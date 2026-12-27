import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@libsql/client';
import {
  ChannelType, type ChatInputCommandInteraction, type Client, type PermissionOverwriteOptions,
  PermissionOverwrites, PermissionsBitField, SlashCommandBuilder,
} from 'discord.js';

const local = createClient({ url: 'file::memory:' });
let voicechat: typeof import('../src/commands/utilities/voicechat').voicechat;
let restore: () => void;

before(async () => {
  const previous = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db } = await import('../src/util/db/drizzle');
    const execute = db.$client.execute;
    restore = () => { db.$client.execute = execute; };
    db.$client.execute = local.execute.bind(local);
    ({ voicechat } = await import('../src/commands/utilities/voicechat'));
  }
  finally {
    if (previous === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = previous;
  }
  await local.execute('CREATE TABLE voice_chats (guildId text, channelId text, ownerId text)');
  await local.execute({ sql: 'INSERT INTO voice_chats VALUES (?, ?, ?)', args: ['server', 'voice', 'owner'] });
});
after(() => { restore?.(); local.close(); });

function fixture() {
  const everyone = { id: 'server' };
  const edits: PermissionOverwriteOptions[] = [];
  const replies: string[] = [];
  const voice = {
    type: ChannelType.GuildVoice,
    permissionOverwrites: {
      edit: async (target: unknown, data: PermissionOverwriteOptions) => {
        assert.equal(target, everyone);
        edits.push(data);
      },
    },
  };
  const run = (mode: string, user = 'owner', server = 'server') => voicechat.execute({
    user: { id: user },
    guild: {
      id: server, roles: { everyone },
      channels: { fetch: async (id: string) => { assert.equal(id, 'voice'); return voice; } },
    },
    options: { getSubcommand: () => 'visibility', getString: () => mode },
    editReply: async ({ content }: { content: string }) => replies.push(content),
  } as unknown as ChatInputCommandInteraction<'cached'>, {} as Client<true>);
  return { run, edits, replies };
}

test('registers a required choice between private and inherited access', () => {
  const data = voicechat.cmd!(new SlashCommandBuilder().setName('voicechat').setDescription(voicechat.description)).toJSON();
  const option = data.options?.find(option => option.name === 'visibility');
  assert.ok(option && 'options' in option);
  const mode = option.options?.[0];
  assert.ok(mode && 'choices' in mode && mode.required);
  assert.deepEqual(mode.choices?.map(choice => choice.value), ['private', 'server']);
});

test('changing visibility preserves unrelated permissions and never explicitly grants access', async () => {
  const { run, edits, replies } = fixture();
  await Promise.all([run('private'), run('server')]);
  assert.deepEqual(edits, [{ ViewChannel: false, Connect: false }, { ViewChannel: null, Connect: null }]);
  const locked = PermissionOverwrites.resolveOverwriteOptions(edits[0]!, {
    allow: new PermissionsBitField('Speak'), deny: new PermissionsBitField('SendMessages'),
  });
  assert.ok(locked.deny.has(['ViewChannel', 'Connect', 'SendMessages']));
  const restored = PermissionOverwrites.resolveOverwriteOptions(edits[1]!, locked);
  assert.deepEqual(restored.allow.toArray(), ['Speak']);
  assert.deepEqual(restored.deny.toArray(), ['SendMessages']);
  assert.match(replies[0]!, /private by default/);
  assert.match(replies[1]!, /server permissions/);
});

test('another member, a different server or an invalid mode cannot change the room', async () => {
  const { run, edits, replies } = fixture();
  await run('server', 'someone-else');
  await run('private', 'owner', 'elsewhere');
  await run('invalid');
  assert.equal(edits.length, 0);
  assert.match(replies[0]!, /do not have/);
  assert.match(replies[1]!, /do not have/);
  assert.match(replies[2]!, /valid visibility/);
});
