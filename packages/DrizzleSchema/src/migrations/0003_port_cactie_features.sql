CREATE TABLE `custom_commands` (
	`guildId` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`actions` text NOT NULL,
	PRIMARY KEY(`guildId`, `name`),
	FOREIGN KEY (`guildId`) REFERENCES `settings`(`Id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `reaction_roles` (
	`guildId` text NOT NULL,
	`channelId` text NOT NULL,
	`messageId` text NOT NULL,
	`emoji` text NOT NULL,
	`roleId` text NOT NULL,
	`toggle` integer DEFAULT true NOT NULL,
	`silent` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`messageId`, `emoji`),
	FOREIGN KEY (`guildId`) REFERENCES `settings`(`Id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `reaction_roles_guild_idx` ON `reaction_roles` (`guildId`);--> statement-breakpoint
CREATE TABLE `temporary_bans` (
	`guildId` text NOT NULL,
	`userId` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	PRIMARY KEY(`guildId`, `userId`),
	FOREIGN KEY (`guildId`) REFERENCES `settings`(`Id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `temporary_bans_expiry_idx` ON `temporary_bans` (`expiresAt`);--> statement-breakpoint
CREATE TABLE `ticket_counters` (
	`guildId` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	FOREIGN KEY (`guildId`) REFERENCES `settings`(`Id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`channelId` text PRIMARY KEY NOT NULL,
	`guildId` text NOT NULL,
	`openerId` text NOT NULL,
	`users` text NOT NULL,
	`closed` integer DEFAULT false NOT NULL,
	`voiceId` text,
	FOREIGN KEY (`guildId`) REFERENCES `settings`(`Id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tickets_voiceId_unique` ON `tickets` (`voiceId`);--> statement-breakpoint
CREATE UNIQUE INDEX `tickets_open_owner_idx` ON `tickets` (`guildId`,`openerId`) WHERE closed = 0;--> statement-breakpoint
CREATE TABLE `voice_chats` (
	`channelId` text PRIMARY KEY NOT NULL,
	`guildId` text NOT NULL,
	`ownerId` text NOT NULL,
	FOREIGN KEY (`guildId`) REFERENCES `settings`(`Id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `voice_chats_guildId_ownerId_unique` ON `voice_chats` (`guildId`,`ownerId`);--> statement-breakpoint
ALTER TABLE `settings` ADD `Tickets` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `VoiceChats` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `Suggestions` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `AuditLogs` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `Reactions` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `LogChannelId` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `ShortenAfterLines` integer;