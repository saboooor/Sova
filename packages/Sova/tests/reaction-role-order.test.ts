import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MessageReaction, User } from 'discord.js';

async function loadHandler() {
  const original = process.env.PRIVATE_TURSO_DATABASE_URL;
  process.env.PRIVATE_TURSO_DATABASE_URL = 'file::memory:';
  try {
    const { db } = await import('../src/util/db/drizzle');
    const { handleReactionRole } = await import('../src/util/guild/reactionRoles');
    return { query: db.query.reactionRoles, handleReactionRole };
  }
  finally {
    if (original === undefined) delete process.env.PRIVATE_TURSO_DATABASE_URL;
    else process.env.PRIVATE_TURSO_DATABASE_URL = original;
  }
}

const rule = { guildId: 'guild', channelId: 'channel', roleId: 'role', toggle: false, silent: true };

function fixture() {
  const changes: string[] = [];
  const guild = {
    id: rule.guildId,
    roles: { cache: new Map([[rule.roleId, { id: rule.roleId, editable: true }]]) },
    members: {
      async fetch({ user }: { user: string }) {
        return {
          user: { bot: false },
          roles: {
            cache: new Map(),
            add: async () => changes.push(`added ${user}`),
            remove: async () => changes.push(`removed ${user}`),
          },
        };
      },
    },
  };
  const reaction = {
    message: { id: 'message', channelId: rule.channelId, guild },
    emoji: { name: '⭐' },
    users: { remove: async () => changes.push('cleared reaction') },
  } as unknown as MessageReaction;
  return { changes, reaction, user: { id: 'one' } as User };
}

test('a slow rule lookup cannot invert add and remove events for the same member', async () => {
  const { query, handleReactionRole } = await loadHandler();
  const { changes, reaction, user } = fixture();
  const original = query.findFirst;
  const gate = Promise.withResolvers<void>();
  let calls = 0;
  Object.assign(query, { async findFirst() {
    if (++calls === 1) await gate.promise;
    return rule;
  } });
  try {
    const add = handleReactionRole(reaction, user, true);
    const remove = handleReactionRole(reaction, user, false);
    await handleReactionRole(reaction, { id: 'two' } as User, true);
    assert.deepEqual(changes, ['added two']);
    gate.resolve();
    await Promise.all([add, remove]);
    assert.deepEqual(changes, ['added two', 'added one', 'removed one']);
  }
  finally {
    gate.resolve();
    query.findFirst = original;
  }
});

test('a failed lookup releases the queue and toggles ignore reaction removals', async () => {
  const { query, handleReactionRole } = await loadHandler();
  const { changes, reaction, user } = fixture();
  const original = query.findFirst;
  let calls = 0;
  Object.assign(query, { async findFirst() {
    if (++calls === 1) throw new Error('offline');
    return { ...rule, toggle: true };
  } });
  try {
    const failure = handleReactionRole(reaction, user, true);
    const retry = handleReactionRole(reaction, user, true);
    const removal = handleReactionRole(reaction, user, false);
    await assert.rejects(failure, /offline/);
    await Promise.all([retry, removal]);
    assert.deepEqual(changes, ['cleared reaction', 'added one']);
  }
  finally {
    query.findFirst = original;
  }
});
