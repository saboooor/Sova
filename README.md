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

Right-click a member and choose **Do action on user** to open a private picker. Choosing an action posts the result in the channel. Cancel or let the picker expire after two minutes to leave the channel unchanged.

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

### Long messages

Set a line threshold in **Moderation and Messages** to replace a long text message with a `message.txt` attachment in the same channel. Use 0 to disable it. Sova skips administrators, pinned messages, thread starters and messages with attachments, stickers, polls, components or forwarded content.

Sova checks the source before posting the file and again before deleting the original. If it sees an edit, deletion, permission change or a new threshold that excludes the message, it tries to remove its copy and leaves the original alone. Discord handles these requests separately, so there is still a short window between the last check and deletion.

### Welcome and departure messages

Open the message builder under **Join Message** or **Leave Message**. Use `{USER MENTION}` or `{USER TAG}` in text to include the member. Select the destination and turn on **Send this message** when you want to start delivery.

Saving with sending off keeps a draft for that event. To erase it, remove all components and save with sending off. Closing the editor without saving discards edits. Image URLs must be complete before saving.

Two people can work on join and leave messages independently. If someone else saves the same event first, copy any text you want to keep, then close and reopen the builder to review the saved version.

### Ticket controls

When you publish a reaction panel from the dashboard, it also lists `/ticket`. If Sova cannot add the reaction, it tries to add a button to the same message. If Discord cannot confirm either control, check the linked panel before posting another copy.

When Sova cannot add reactions to a new ticket or a close or reopen message, it tries to add buttons to that same message. If posting the controls fails, the registered ticket stays available. Check that your description appeared before posting it again. Use `/close` to close the ticket. Staff can use `/open` to reopen it or `/deleteticket` to delete a closed ticket.

The daily inactivity check waits for 24 hours without messages. It skips occupied voice channels and tickets where Sova cannot read the history. A reply received while the check is waiting keeps the ticket open.

### Ticket transcripts

In the dashboard’s **Tickets** section, turn off **Upload ticket transcripts when tickets close** to keep ticket messages out of the transcript service. You can still choose a **Ticket closure log** for staff. Participants still get closure notices.

Uploads default to on for compatibility. When enabled, Sova sends the conversation, author details and attachment links to `transcript.luminescent.dev` and shares the link with participants and staff, even if you did not select a log channel. The setting applies to tickets that are already open, including automatic closures. Sova checks it again before uploading and before sharing the link. Turning uploads off cannot recall an upload already sent or in progress.

If another administrator changes ticket settings while your editor is open, refresh and review the new values before saving.

### Custom commands

In the dashboard’s Custom Commands section, enter a command name, description, and reply. New replies are private by default. Select **Show the reply to everyone in the channel** to make it public.

Use **Edit** to change an existing command. If another manager saved changes while your editor was open, refresh the page and review their changes before trying again.

Choose **Edit actions as JSON** for embeds, delays, channel edits, or role changes. For example, `[{"type":1,"content":"Welcome!","ephemeral":true}]` sends a private reply. Actions run in order.

For private replies, omit `channelId`. A channel ID or `"sameChannel"` posts to everyone who can see that channel. If a saved message combines `"ephemeral":true` with a channel target, Sova stops before running any actions. Remove the target to keep the reply private.

| Type | Fields |
| --- | --- |
| 1 | `content` or `embeds`, optional `ephemeral`, optional `channelId` for public posts |
| 2 | `ms` for a delay |
| 3 | `channelId` with optional `name`, `topic`, or `parentId` |
| 4 | `roleId` with optional `add`, `remove`, `toggle`, `name`, `color`, or `hoist` |

### Database migration

Before starting the updated bot, run `bun --bun drizzle-kit migrate` from `packages/Sova` with the Turso environment configured. The migration extends the existing Sova database and preserves saved join and leave messages.

### Contributors
![Contributors](https://contrib.rocks/image?repo=saboooor/sova)
