import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterGuilds } from './filterGuilds';

const guilds = [
  { id: '123456789012345678', name: 'Café Club', mutual: false },
  { id: '123456789012345679', name: 'Café Club', mutual: true },
  { id: '239876543210987654', name: 'Night Owls', mutual: true },
  { id: '451234567890123456', name: 'Games [EU]', mutual: false },
];

test('clearing a search restores both groups in their original order', () => {
  assert.deepEqual(filterGuilds(guilds, 'night'), { managed: [guilds[2]], invitable: [] });
  for (const query of ['', '   ']) {
    assert.deepEqual(filterGuilds(guilds, query), {
      managed: [guilds[1], guilds[2]], invitable: [guilds[0], guilds[3]],
    });
  }
});

test('matches literal, case-insensitive name fragments in both groups', () => {
  assert.deepEqual(filterGuilds(guilds, '  FE\u0301 Cl  '), {
    managed: [guilds[1]], invitable: [guilds[0]],
  });
  assert.deepEqual(filterGuilds(guilds, '[eu'), { managed: [], invitable: [guilds[3]] });
});

test('distinguishes adjacent Discord IDs without losing precision', () => {
  assert.deepEqual(filterGuilds(guilds, '123456789012345679'), { managed: [guilds[1]], invitable: [] });
  assert.deepEqual(filterGuilds(guilds, '9012345678'), { managed: [], invitable: [guilds[0]] });
});

test('no matches and no administered servers return empty groups', () => {
  assert.deepEqual(filterGuilds(guilds, 'absent'), { managed: [], invitable: [] });
  assert.deepEqual(filterGuilds([], ''), { managed: [], invitable: [] });
});
