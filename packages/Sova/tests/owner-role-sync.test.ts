import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { type Client, Collection } from 'discord.js';
import { createLogger } from 'winston';
import sync from '../src/events/clientReady/guildowners';

const previous = global.logger;
before(() => { global.logger = createLogger({ silent: true }); });
after(() => { global.logger = previous; });

const support = '811354612547190794';
const community = '971827078775328858';

function fixture(failing = '') {
  const calls: string[] = [];
  const completed: string[] = [];
  const member = (id: string, roles: string[]) => {
    const update = async (op: string, role: string) => {
      const key = `${op}:${id}:${role}`;
      calls.push(key);
      await new Promise(resolve => setImmediate(resolve));
      if (id === failing) throw new Error('unavailable');
      completed.push(key);
    };
    return {
      id, user: { username: id },
      roles: {
        cache: new Set(roles),
        add: (role: string) => update('add', role),
        remove: (role: string) => update('remove', role),
      },
    };
  };
  const members = new Collection([
    ['owner', member('owner', [community])],
    ['other', member('other', [community, 'customer'])],
    ['former', member('former', [community, 'customer'])],
    ['new', member('new', [])],
  ]);
  const customer = { id: 'customer', name: 'Sova User', members: members.filter(m => m.roles.cache.has('customer')) };
  const server = {
    available: true, ownerId: 'other', members: { cache: members },
    roles: { cache: new Collection<string, { id: string; name: string }>([
      ['customer', customer], [community, { id: community, name: 'Community' }],
    ]) },
  };
  const guilds = new Collection<string, { ownerId: string; available: boolean }>([[support, server]]);
  for (let i = 0; i < 100; i++) guilds.set(String(i), { ownerId: 'owner', available: true });
  const client = { user: { username: 'Sova' }, guilds: { cache: guilds } } as unknown as Client<true>;
  return { client, calls, completed };
}

test('one owner of 100 guilds gets one grant and all updates finish before returning', async () => {
  const { client, calls, completed } = fixture();
  await sync(client);
  const expected = ['add:owner:customer', 'remove:former:customer', `add:new:${community}`];
  assert.deepEqual(calls.sort(), expected.sort());
  assert.deepEqual(completed.sort(), expected);
});

test('one rejected role change does not interrupt other members', async () => {
  const { client, completed } = fixture('owner');
  await sync(client);
  assert.deepEqual(completed.sort(), ['remove:former:customer', `add:new:${community}`].sort());
});

test('an unavailable guild prevents speculative removals but allows verified grants', async () => {
  const { client, calls } = fixture();
  Object.assign(client.guilds.cache.get('0')!, { available: false, ownerId: undefined });
  await sync(client);
  assert.deepEqual(calls.sort(), ['add:owner:customer', `add:new:${community}`].sort());
});
