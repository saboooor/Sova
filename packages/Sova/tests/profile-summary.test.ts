import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GuildMember, MessageFlags, type ChatInputCommandInteraction, type Client, type ContainerBuilder, type ContextMenuCommandInteraction } from 'discord.js';
import { userinfo } from '../src/commands/utilities/userinfo';
import { context } from '../src/context/userInfo';

const role = (index: number) => `<@&${1000000000000000000n + BigInt(index)}>`;

function profile(count: number, activities: object[] = [], joinedTimestamp: number | null = 1_700_000_000_000) {
  const user = {
    id: '1000000000000000001', username: 'Member', createdTimestamp: 1_600_000_000_000, accentColor: 0,
    async fetch() { return this; },
    toString: () => '<@1000000000000000001>',
    displayAvatarURL: () => 'https://example.org/avatar.png',
    bannerURL: () => 'https://example.org/banner.png',
  };
  const cache = new Map(Array.from({ length: count }, (_, i) => [
    i, { rawPosition: i, toString: () => role(i) },
  ]));
  const member = Object.create(GuildMember.prototype, {
    id: { value: user.id }, user: { value: user }, displayName: { value: 'Nickname' },
    avatarURL: { value: () => null }, joinedTimestamp: { value: joinedTimestamp },
    roles: { value: { cache } }, presence: { value: { status: 'online', activities } },
  }) as GuildMember;
  const replies: string[][] = [];
  const interaction = {
    options: { getUser: () => user, getMember: () => member },
    async editReply(payload: { components: ContainerBuilder[]; flags: number; allowedMentions: unknown }) {
      assert.equal(payload.flags, MessageFlags.IsComponentsV2);
      assert.deepEqual(payload.allowedMentions, { parse: [] });
      const card = payload.components[0]!.toJSON();
      const text: string[] = [];
      JSON.stringify(card, (key, value: unknown) => {
        if (key === 'content' && typeof value === 'string') text.push(value);
        return value;
      });
      assert.ok(text.join('').length <= 4000, `Profile has ${text.join('').length} characters`);
      assert.ok(card.components.length <= 10);
      assert.equal(card.accent_color, 0);
      replies.push(text);
    },
  };
  return async (menu = false) => {
    if (menu) await context.execute(interaction as unknown as ContextMenuCommandInteraction<'cached'>, {} as Client<true>, member);
    else await userinfo.execute(interaction as unknown as ChatInputCommandInteraction, {} as Client<true>);
    assert.equal(replies.length, 1);
    return replies[0]!.join('\n');
  };
}

test('a normal profile keeps every role in descending order and both dates', async () => {
  const result = await profile(3)();
  assert.ok(result.includes('Nickname (Member)'));
  assert.ok(result.includes(`**Roles**\n${role(2)}, ${role(1)}, ${role(0)}`));
  assert.ok(result.includes('**Joined Server**\n<t:1700000000>\n<t:1700000000:R>'));
  assert.ok(result.includes('**Created Account**\n<t:1600000000>\n<t:1600000000:R>'));
  assert.doesNotMatch(result, /more/);
});

test('the context menu never invents a 1970 join date for an incomplete member', async () => {
  const result = await profile(0, [], null)(true);
  assert.doesNotMatch(result, /<t:0/);
  assert.ok(result.includes('**Joined Server**\nUnknown'));
  assert.ok(result.includes('**Roles**\nNone'));
});

test('large role lists retain whole mentions, the highest roles and an accurate omitted count', async () => {
  const result = await profile(210)();
  const shown = result.match(/<@&\d+>/g) ?? [];
  assert.ok(shown.length > 100 && shown.length < 210);
  assert.deepEqual(shown, Array.from({ length: shown.length }, (_, index) => role(209 - index)));
  assert.ok(result.includes(`+${210 - shown.length} more`));
  assert.ok(result.includes('**Joined Server**\n<t:1700000000>'));
});

test('roles and activities share the text budget even when the individual fields fit', async () => {
  const activities = Array.from({ length: 4 }, (_, i) => ({
    name: `App ${i}`, state: 'a'.repeat(120), details: 'b'.repeat(120),
    assets: { largeImageURL: () => 'https://example.org/art.png' },
  }));
  const result = await profile(149, activities)();
  assert.match(result, /\*\*App 3\*\*/);
  assert.ok(result.includes(role(148)));
  assert.match(result, /\+\d+ more/);
});

test('extra activities leave room for role and join information', async () => {
  const activities = Array.from({ length: 12 }, (_, i) => ({ name: `App ${i}` }));
  const result = await profile(1, activities)();
  assert.ok(result.includes('**App 0**'));
  assert.ok(result.includes('+8 more'));
  assert.ok(result.includes(role(0)));
  assert.ok(result.includes('**Joined Server**'));
});

test('an oversized activity does not hide the remaining status or the profile', async () => {
  const result = await profile(3, [
    { name: 'Oversized', details: '🌙'.repeat(2100) },
    { name: 'Custom Status', state: 'Still here' },
  ])();
  assert.doesNotMatch(result, /Oversized/);
  assert.ok(result.includes('## Activities (+1 more)'));
  assert.ok(result.includes('Still here'));
  assert.ok(result.includes(role(2)));
});
