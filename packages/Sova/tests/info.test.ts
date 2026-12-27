import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatInputCommandInteraction, Client } from 'discord.js';
import packageJSON from '../package.json';
import { info } from '../src/commands/utilities/info';

async function developer(username?: string) {
  const cache = new Map();
  if (username) cache.set('249638347306303499', { username });
  const client = {
    user: { username: 'Sova', displayAvatarURL: () => 'https://example.org/sova.png' },
    users: { cache },
  } as unknown as Client<true>;
  const replies: string[] = [];
  await info.execute({
    async reply(payload: unknown) { replies.push(JSON.stringify(payload)); },
  } as unknown as ChatInputCommandInteraction, client);
  assert.equal(replies.length, 1);
  const components: { content?: string }[] = JSON.parse(replies[0]!).components[0].components;
  return components.find(component => component.content?.startsWith('**Developer**'))?.content;
}

test('info can render on a cold start using the package author alone', async () => {
  assert.equal(await developer(), `**Developer**\n\`\`\`${packageJSON.author}\`\`\``);
});

test('info still includes the developer handle when available', async () => {
  assert.equal(await developer('developer'), `**Developer**\n\`\`\`${packageJSON.author} | @developer\`\`\``);
});
