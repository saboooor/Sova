import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type ChatInputCommandInteraction, type Client, GuildMember } from 'discord.js';
import { avatar } from '../src/commands/utilities/avatar';
import { userinfo } from '../src/commands/utilities/userinfo';
import { getProfileTarget } from '../src/util/misc/userinfo';

function fixture(select = true) {
  const edits: string[] = [];
  let fetches = 0;
  const user = {
    id: 'target', username: 'Target', createdTimestamp: 1234567890,
    async fetch() { fetches++; return this; },
    toString: () => '<@target>',
    avatarURL: () => null, displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/4.png',
    bannerURL: () => null,
  };
  const member = Object.create(GuildMember.prototype, {
    id: { value: 'caller' }, displayName: { value: 'Caller' },
    avatarURL: { value: () => 'https://example.com/caller.png' },
  });
  const interaction = {
    member, user: { id: member.id }, options: {
      getUser: () => select ? user : null,
      getMember: () => null,
    },
    async editReply(payload: unknown) {
      await Promise.resolve();
      edits.push(JSON.stringify(payload));
    },
  } as unknown as ChatInputCommandInteraction;
  return { interaction, edits, fetches: () => fetches };
}

test('avatar for a non-member uses their default image and excludes the caller', async () => {
  const { interaction, edits } = fixture();
  await avatar.execute(interaction, {} as Client<true>);
  assert.match(edits[0]!, /Target's Personal Avatar/);
  assert.match(edits[0]!, /avatars\/4.png/);
  assert.doesNotMatch(edits[0]!, /caller|Server Avatar/i);
});

test('userinfo fetches once and waits for the selected account without unrelated server data', async () => {
  const { interaction, edits, fetches } = fixture();
  await userinfo.execute(interaction, {} as Client<true>);
  assert.equal(fetches(), 1);
  assert.match(edits[0]!, /<@target>/);
  assert.match(edits[0]!, /avatars\/4.png/);
  assert.doesNotMatch(edits[0]!, /caller|Joined Server|Roles/i);
});

test('omitting the option still resolves the caller and their server profile', () => {
  const { interaction } = fixture(false);
  assert.equal(getProfileTarget(interaction).member, interaction.member);
  assert.equal(getProfileTarget(interaction).user, interaction.user);
});

test('lookup failures propagate to the command error handler', async () => {
  const { interaction } = fixture();
  const selected = interaction.options.getUser('user', true);
  selected.fetch = async () => { throw new Error('failed to fetch'); };
  await assert.rejects(async () => userinfo.execute(interaction, {} as Client<true>), /failed to fetch/);
});
