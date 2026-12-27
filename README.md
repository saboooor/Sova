<img src="https://sova.fyi/icon-512x512.png" width="20%" alt="Sova">

# Sova Discord Bot
This is the source code for my public Discord bot, Sova.

[![Discord](https://discord.com/api/guilds/811354612547190794/widget.png)](https://discord.gg/Bsefgbaedz)
[![CodeFactor](https://www.codefactor.io/repository/github/saboooor/sova/badge/master)](https://www.codefactor.io/repository/github/saboooor/sova/overview/master)
![Lines](https://tokei.rs/b1/github/saboooor/sova)
![Discord Bots](https://top.gg/api/widget/upvotes/848775888673439745.svg)
![Discord Bots](https://top.gg/api/widget/upvotes/765287593762881616.svg)

#### Use `/help` to browse commands or `/help command:voicechat` for usage and options
I'm not perfect at coding this bot so if you do find any bugs, [contact us here](https://sova.fyi/discord) and we'll fix it ASAP

## Bulk Message Clear
- Query specific messages with author or text
- Can select more than 100 messages to clear

## Fun and Games
- Tic Tac Toe
- Rock Paper Scissors
- 21 Questions
- Button grid
- 8 Ball
- Coin Flip
- Rating

## Action commands
- awooga
- bite
- bonk
- giggle
- hug
- kill
- kiss
- lick
- mad
- nuzzle
- stare
- Has support for user right click menus!

## Utility
- userinfo
- avatar
- serverinfo
- Right click a message for raw embed or message content
- GitHub repository viewer

## Server features

- **Moderation** supports `/ban`, `/kick`, and `/unban` with banned-user autocomplete. Pass a duration such as `7d` to `/ban` for automatic expiry. Moderators can use `/tempbans` to check scheduled unbans in order of expiry.
- **Tickets** can be opened with `/ticket` or a panel published from the dashboard. Use the dashboard’s Tickets section for the staff role, category, transcripts, button or reaction controls, and optional inactivity auto-close.
- **Suggestions** use `/suggest create`, `approve`, and `deny`. Members can use `/suggest results` in a discussion thread or pass a message ID to see live 👍 and 👎 totals privately. React with 🔔 to subscribe to the decision. Set the destination and discussion threads in the dashboard.
- **Personal voice channels** use `/voicechat` to create a channel and manage access. Set the category and default visibility in the dashboard.
- **Server automation** includes reaction roles, automatic reactions, and custom slash commands. Configure them in the server dashboard alongside audit destinations, join and leave messages, moderation logs, and the long-message shortener.

### Custom commands

In the dashboard’s Custom Commands section, enter a command name, description, and reply. New replies are private by default. Select **Show the reply to everyone in the channel** to make it public.

Choose **Edit actions as JSON** for embeds, delays, channel edits, or role changes. For example, `[{"type":1,"content":"Welcome!","ephemeral":true}]` sends a private reply. Actions run in order.

| Type | Fields |
| --- | --- |
| 1 | `content`, `embeds`, `ephemeral`, optional `channelId` or `sameChannel` |
| 2 | `ms` for a delay |
| 3 | `channelId` with optional `name`, `topic`, or `parentId` |
| 4 | `roleId` with optional `add`, `remove`, `toggle`, `name`, `color`, or `hoist` |

### Database migration

Before starting the updated bot, run `bun --bun drizzle-kit migrate` from `packages/Sova` with the Turso environment configured. The migration extends the existing Sova database and preserves saved join and leave messages.

### Contributors
![Contributors](https://contrib.rocks/image?repo=saboooor/sova)
