import { ActionRowBuilder, ButtonBuilder, ContainerBuilder } from '@discordjs/builders';
import type { RequestEventBase } from '@qwik.dev/router';
import { customCommands, reactionRoles, settings } from '@sova/drizzle-schema';
import {
  ApplicationCommandType, ButtonStyle, ChannelType, MessageFlags, RESTJSONErrorCodes, Routes,
  type APIApplicationCommand, type APIMessage, type RESTPatchAPIChannelMessageJSONBody, type RESTPostAPIChannelMessageJSONBody,
} from 'discord-api-types/v10';
import { and, eq, isNull } from 'drizzle-orm';
import { RE2JS } from 're2js';
import { editorRevision } from './editorRevision';
import { parseCustomActions } from './customActions';
import { actionJSONLimit, replyJSON } from './replyEditor';
import { discordBot, DiscordBotError } from './discordBot';
import { formField, guildChannel, InvalidSettings, type DB, type Guild } from './guildSettings';
import { checkReactionRolePermissions, parseReaction } from './reactionRoles';

const snowflake = /^\d{17,20}$/;
const sections = new Set(['custom-commands', 'reaction-roles', 'auto-reactions', 'ticket-panel']);
type Fields = Record<string, unknown>;
type SetupResult = { message: string; url?: string };

export function isSetupSection(section: string) {
  return sections.has(section);
}

function commandRevision({ guildId, name, description, actions }: typeof customCommands.$inferSelect) {
  return editorRevision([guildId, name, description, actions]);
}

export async function loadGuildSetup(db: DB, guildId: string) {
  const [commands, roles] = await Promise.all([
    db.query.customCommands.findMany({ where: eq(customCommands.guildId, guildId), orderBy: customCommands.name }),
    db.query.reactionRoles.findMany({ where: eq(reactionRoles.guildId, guildId), orderBy: [reactionRoles.channelId, reactionRoles.messageId] }),
  ]);
  const editable = await Promise.all(commands.map(async command => ({ ...command, revision: await commandRevision(command) })));
  return { customCommands: editable, reactionRoles: roles };
}

async function ensureSettings(db: DB, guildId: string) {
  await db.insert(settings).values({ Id: guildId }).onConflictDoNothing();
}

async function saveCustomCommand(request: RequestEventBase, db: DB, { guild, channels, roles }: Guild, data: Fields) {
  const name = formField(data, 'name').trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,32}$/.test(name)) throw new InvalidSettings('Use 1–32 letters, digits, hyphens, or underscores for the command name.');
  const remove = formField(data, 'operation') === 'remove';
  const applicationId = request.env.get('CLIENT_ID');
  if (!applicationId || !snowflake.test(applicationId)) throw new Error('CLIENT_ID is not configured.');
  const guildRoute = Routes.applicationGuildCommands(applicationId, guild.id);
  const where = and(eq(customCommands.guildId, guild.id), eq(customCommands.name, name));
  const existing = await db.query.customCommands.findFirst({ where });
  const revision = formField(data, 'revision');
  const conflict = 'This command changed while you were editing. Refresh the page and review it before saving.';
  if ((remove || revision) && !existing) throw new InvalidSettings('This command was removed. Refresh the page and try again.');
  if (existing && !revision && !remove) throw new InvalidSettings('That command already exists. Select Edit to change it.');
  if (existing && revision !== await commandRevision(existing)) throw new InvalidSettings(conflict);
  const unchanged = existing
    ? and(where, eq(customCommands.description, existing.description), eq(customCommands.actions, existing.actions))
    : where;

  const lookup = (commands: APIApplicationCommand[]) =>
    commands.find(command => command.type === ApplicationCommandType.ChatInput && command.name === name);

  if (remove) {
    const registered = lookup(await discordBot<APIApplicationCommand[]>(request, guildRoute));
    if (registered) {
      await discordBot(request, Routes.applicationGuildCommand(applicationId, guild.id, registered.id), 'DELETE')
        .catch(err => {
          if (!(err instanceof DiscordBotError && err.code === RESTJSONErrorCodes.UnknownApplicationCommand)) throw err;
        });
    }
    const deleted = await db.delete(customCommands).where(unchanged).returning({ name: customCommands.name });
    if (!deleted.length) throw new InvalidSettings('This command changed during removal. Refresh the page and save it again to register it.');
    return `Removed /${name}.`;
  }

  const description = formField(data, 'description').trim();
  if (!description || description.length > 100) throw new InvalidSettings('Use 1–100 characters for the command description.');

  let actions;
  try {
    const reply = data.reply === undefined ? undefined : formField(data, 'reply').replace(/\r\n?/g, '\n');
    if (reply !== undefined && data.actions !== undefined) throw new Error('Choose a reply or an action list.');
    if (reply !== undefined && (!reply.trim() || reply.length > 2000)) throw new Error('Enter a reply of 1–2,000 characters.');
    const input = reply === undefined ? formField(data, 'actions').replace(/\r\n?/g, '\n') : replyJSON(reply, formField(data, 'publicReply') === 'on');
    if (input.length > actionJSONLimit) throw new Error('The action JSON must be 6,000 characters or less.');
    actions = parseCustomActions(input);
  }
  catch (err) {
    throw new InvalidSettings(err instanceof Error ? err.message.slice(0, 250) : 'Enter a valid action list.');
  }

  for (const action of actions) {
    if ((action.type === 3 || (action.type === 1 && action.channelId && action.channelId !== 'sameChannel'))
      && !channels.some(channel => channel.id === action.channelId)) {
      throw new InvalidSettings('Action channels must belong to this server.');
    }
    if (action.type === 3 && action.parentId
      && !channels.some(channel => channel.id === action.parentId && channel.type === ChannelType.GuildCategory)) {
      throw new InvalidSettings('The parent channel must be a category in this server.');
    }
    if (action.type === 4 && !roles.some(role => role.id === action.roleId && role.id !== guild.id && !role.managed)) {
      throw new InvalidSettings('Choose a role in this server that Sova can manage.');
    }
  }

  const [global, local] = await Promise.all([
    discordBot<APIApplicationCommand[]>(request, Routes.applicationCommands(applicationId)),
    discordBot<APIApplicationCommand[]>(request, guildRoute),
  ]);
  if (lookup(global)) throw new InvalidSettings('That name is already in use by a built-in command.');
  const registered = lookup(local);
  if (registered && !existing) throw new InvalidSettings('That name already belongs to a server command.');

  // Keep the saved configuration available for retry if registration fails.
  await ensureSettings(db, guild.id);
  // A second manager may have saved while the Discord lookups were in flight.
  const saved = existing
    ? await db.update(customCommands).set({ description, actions }).where(unchanged).returning({ name: customCommands.name })
    : await db.insert(customCommands).values({ guildId: guild.id, name, description, actions }).onConflictDoNothing().returning({ name: customCommands.name });
  if (!saved.length) throw new InvalidSettings(conflict);
  try {
    if (registered && registered.description !== description) {
      await discordBot(request, Routes.applicationGuildCommand(applicationId, guild.id, registered.id), 'PATCH', { description });
    }
    else if (!registered) {
      await discordBot(request, guildRoute, 'POST', { name, description, type: ApplicationCommandType.ChatInput });
    }
  }
  catch (err) {
    console.error('Custom command registration failed', err);
    throw new InvalidSettings('The configuration was saved, but Discord registration failed. Refresh the page, select Edit and save again to retry.');
  }
  return `Saved /${name}.`;
}

async function saveReactionRole(request: RequestEventBase, db: DB, guildData: Guild, data: Fields) {
  const guildId = guildData.guild.id;
  const messageId = formField(data, 'message').trim();
  const channelId = formField(data, 'channel');
  if (!snowflake.test(messageId)) throw new InvalidSettings('Enter the Discord message ID.');
  const emoji = parseReaction(formField(data, 'emoji').trim());
  const where = and(
    eq(reactionRoles.guildId, guildId), eq(reactionRoles.channelId, channelId),
    eq(reactionRoles.messageId, messageId), eq(reactionRoles.emoji, emoji.key),
  );
  const existing = await db.query.reactionRoles.findFirst({ where });
  if (formField(data, 'operation') === 'remove') {
    if (!existing) throw new InvalidSettings('That reaction role is already gone.');
    await db.delete(reactionRoles).where(where);
    return 'Reaction role removed.';
  }

  const roleId = formField(data, 'role');
  const toggle = formField(data, 'toggle') === 'on';
  const silent = formField(data, 'silent') === 'on';
  await checkReactionRolePermissions(request, guildData, { channelId, roleId, toggle });
  if (!emoji.route && !existing) {
    throw new InvalidSettings('Enter the full custom emoji mention when adding a reaction role.');
  }

  if (emoji.route) {
    await discordBot(request, Routes.channelMessageOwnReaction(channelId, messageId, emoji.route), 'PUT');
  }
  await ensureSettings(db, guildId);
  await db.insert(reactionRoles).values({
    guildId, channelId, messageId, emoji: emoji.key, roleId, toggle, silent,
  }).onConflictDoUpdate({
    target: [reactionRoles.messageId, reactionRoles.emoji],
    set: { roleId, toggle, silent },
    setWhere: and(eq(reactionRoles.guildId, guildId), eq(reactionRoles.channelId, channelId)),
  });
  return 'Reaction role saved.';
}

async function saveAutoReaction(db: DB, guildId: string, data: Fields) {
  const pattern = formField(data, 'pattern');
  if (!pattern.trim() || pattern.length > 150) throw new InvalidSettings('Use a regular expression with 1–150 characters.');
  const remove = formField(data, 'operation') === 'remove';
  const initialPattern = formField(data, 'previousPattern') || pattern;
  const raw = formField(data, 'emojis').trim();
  const emojis = raw ? [...new Set(raw.split(/\s+/))] : [];
  const caseSensitive = formField(data, 'caseSensitive') === 'on';

  if (!remove) {
    if (!emojis.length || emojis.length > 5 || raw.length > 150) throw new InvalidSettings('Enter one to five emojis separated by spaces.');
    for (const emoji of emojis) parseReaction(emoji);
  }

  await ensureSettings(db, guildId);
  // A compare-and-swap keeps unrelated rules from being lost during simultaneous edits.
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await db.query.settings.findFirst({ where: eq(settings.Id, guildId), columns: { Reactions: true } });
    if (!row) throw new InvalidSettings('The server settings could not be loaded.');
    const rules = row.Reactions ?? [];
    const existing = rules.find(rule => rule.pattern === initialPattern);
    if (remove && !existing) return 'Reaction rule already removed.';
    if (!remove && formField(data, 'previousPattern') && !existing) throw new InvalidSettings('That reaction rule was removed. Refresh the page and try again.');
    if (!remove && initialPattern !== pattern && rules.some(rule => rule.pattern === pattern)) {
      throw new InvalidSettings('That regular expression already has a reaction rule.');
    }
    const remaining = rules.filter(rule => rule.pattern !== initialPattern);
    if (!remove && remaining.length >= 20) throw new InvalidSettings('A server can have up to 20 automatic reaction rules.');
    const flags = (existing?.flags ?? '').replaceAll('i', '') + (caseSensitive ? '' : 'i');
    if (!remove) {
      try {
        RE2JS.compile(pattern, (flags.includes('i') ? RE2JS.CASE_INSENSITIVE : 0)
          | (flags.includes('m') ? RE2JS.MULTILINE : 0)
          | (flags.includes('s') ? RE2JS.DOTALL : 0));
      }
      catch {
        throw new InvalidSettings('Enter a valid RE2 pattern. Lookarounds and backreferences are unsupported.');
      }
    }
    const unchanged = row.Reactions === null ? isNull(settings.Reactions) : eq(settings.Reactions, row.Reactions);
    const next = remove ? remaining : [...remaining, { pattern, flags, emojis }];
    const updated = await db.update(settings).set({ Reactions: next })
      .where(and(eq(settings.Id, guildId), unchanged)).returning({ id: settings.Id });
    if (updated.length) return remove ? 'Reaction rule removed.' : 'Reaction rule saved.';
  }
  throw new InvalidSettings('Reaction rules changed while you were editing. Try saving again.');
}

async function publishTicketPanel(request: RequestEventBase, db: DB, guildData: Guild, data: Fields): Promise<SetupResult> {
  const guildId = guildData.guild.id;
  const { id: channelId } = guildChannel(guildData, formField(data, 'channel'));
  const settings = await db.query.settings.findFirst({ where: (table, { eq }) => eq(table.Id, guildId), columns: { Tickets: true } });
  if (settings?.Tickets?.enabled === false) throw new InvalidSettings('Enable tickets and save your ticket settings before publishing a panel.');

  const reactions = settings?.Tickets?.mode === 'reactions';
  const title = 'Need help? No problem!';
  const emoji = '🎫';
  const buttonText = 'Use the button to open a private support ticket.';
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('create_ticket').setStyle(ButtonStyle.Primary).setEmoji({ name: emoji }).setLabel('Open Ticket'),
  );
  const payload: RESTPostAPIChannelMessageJSONBody = reactions ? {
    embeds: [{ title, description: `React with ${emoji} or use /ticket to open a private support ticket.` }],
  } : {
    flags: MessageFlags.IsComponentsV2,
    components: [new ContainerBuilder().addTextDisplayComponents(text => text.setContent(`## ${title}\n${buttonText}`))
      .addActionRowComponents(row).toJSON()],
  };
  const panel = await discordBot<APIMessage>(request, Routes.channelMessages(channelId), 'POST', payload);
  if (!panel?.id || !snowflake.test(panel.id) || panel.channel_id !== channelId) {
    throw new InvalidSettings('Discord did not confirm the ticket panel. Check the selected channel before posting again.');
  }
  const url = `https://discord.com/channels/${guildId}/${channelId}/${panel.id}`;
  if (reactions) {
    try {
      await discordBot(request, Routes.channelMessageOwnReaction(channelId, panel.id, emoji), 'PUT');
    }
    catch (err) {
      if (err instanceof DiscordBotError && err.status === 404) throw err;
      // The original embed already offers /ticket. Never delete or repost it on an uncertain response.
      const instructions = { message: 'The panel includes /ticket instructions. Check the controls in Discord before posting again.', url };
      if (err instanceof DiscordBotError && err.status === 429) return instructions;
      const edit: RESTPatchAPIChannelMessageJSONBody = {
        embeds: [{ title, description: buttonText }],
        components: [row.toJSON()],
        allowed_mentions: { parse: [] },
      };
      try {
        await discordBot(request, Routes.channelMessage(channelId, panel.id), 'PATCH', edit);
        return { message: 'Sova could not add the reaction, so the panel now uses a button.', url };
      }
      catch (editError) {
        if (editError instanceof DiscordBotError && editError.status === 404) throw editError;
        return instructions;
      }
    }
  }
  return { message: 'Ticket panel posted.', url };
}

export async function saveGuildSetup(request: RequestEventBase, db: DB, guild: Guild, data: Fields): Promise<SetupResult> {
  switch (formField(data, 'section')) {
  case 'custom-commands':
    return { message: await saveCustomCommand(request, db, guild, data) };
  case 'reaction-roles':
    return { message: await saveReactionRole(request, db, guild, data) };
  case 'auto-reactions':
    return { message: await saveAutoReaction(db, guild.guild.id, data) };
  case 'ticket-panel':
    return publishTicketPanel(request, db, guild, data);
  default:
    throw new InvalidSettings('Unknown setup section.');
  }
}
