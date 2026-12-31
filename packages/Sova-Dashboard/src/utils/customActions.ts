import { EmbedBuilder, embedLength } from '@discordjs/builders';
import type { customCommands } from '@sova/drizzle-schema';
import type { APIEmbed } from 'discord-api-types/v10';

type SavedCommand = typeof customCommands.$inferSelect;
type CustomAction = SavedCommand['actions'][number];
const snowflake = /^\d{17,20}$/;

export function parseCustomActions(json: string): CustomAction[] {
  const actions: unknown = JSON.parse(json);
  if (!Array.isArray(actions) || !actions.length || actions.length > 10) throw new Error('Provide between one and ten actions.');
  let wait = 0;
  for (const action of actions) {
    if (!action || typeof action !== 'object') throw new Error('Each action must be an object.');
    switch (action.type) {
    case 1:
      if ((action.content !== undefined && (typeof action.content !== 'string' || action.content.length > 2000))
        || (!action.content?.trim() && !action.embeds?.length)
        || (action.ephemeral !== undefined && typeof action.ephemeral !== 'boolean')
        || (action.channelId !== undefined && action.channelId !== 'sameChannel' && (typeof action.channelId !== 'string' || !snowflake.test(action.channelId)))
        || (action.embeds !== undefined && (!Array.isArray(action.embeds) || action.embeds.length > 10))) {
        throw new Error('Invalid message action.');
      }
      if (action.ephemeral && action.channelId) {
        throw new Error('Private replies cannot target a channel. Remove channelId to reply privately.');
      }
      if (action.embeds !== undefined) {
        const size = action.embeds.reduce((sum: number, embed: APIEmbed) => sum + embedLength(embed), 0);
        if (size > 6000) throw new Error('Embeds must contain at most 6000 characters in total.');
        for (const embed of action.embeds) new EmbedBuilder(embed).toJSON();
      }
      break;
    case 2:
      if (!Number.isInteger(action.ms) || action.ms < 0) throw new Error('A delay requires a nonnegative integer ms.');
      wait += action.ms;
      if (wait > 60_000) throw new Error('Total delay must be 60 seconds or less.');
      break;
    case 3:
      if (typeof action.channelId !== 'string' || !snowflake.test(action.channelId)
        || (action.name !== undefined && (typeof action.name !== 'string' || !action.name.length || action.name.length > 100))
        || (action.topic !== undefined && (typeof action.topic !== 'string' || action.topic.length > 1024))
        || (action.parentId !== undefined && action.parentId !== null && (typeof action.parentId !== 'string' || !snowflake.test(action.parentId)))) {
        throw new Error('Invalid channel action.');
      }
      break;
    case 4:
      if (typeof action.roleId !== 'string' || !snowflake.test(action.roleId)
        || (action.name !== undefined && (typeof action.name !== 'string' || !action.name.length || action.name.length > 100))
        || (action.color !== undefined && (!Number.isInteger(action.color) || action.color < 0 || action.color > 0xffffff))
        || [action.hoist, action.add, action.remove, action.toggle].some(value => value !== undefined && typeof value !== 'boolean')) {
        throw new Error('Invalid role action.');
      }
      break;
    default:
      throw new Error('Action type must be 1 (message), 2 (delay), 3 (channel), or 4 (role).');
    }
  }
  return actions;
}
