import type { Client, MessageReaction, PartialMessageReaction, PartialUser, User } from 'discord.js';
import { handleReactionRole } from '~/util/guild/reactionRoles';

export default async (_client: Client, reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) =>
  handleReactionRole(reaction, user, false);
