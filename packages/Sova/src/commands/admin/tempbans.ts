import { PermissionFlagsBits } from 'discord.js';
import { asc, eq } from 'drizzle-orm';
import guildOnly from '~/commonOptions/guildOnly';
import type { Command } from '~/lists/Objects';
import { db, temporaryBans } from '~/util/db/drizzle';

const pageSize = 10;

export const tempbans: Command<'cached'> = {
  description: 'View scheduled unbans for this server, soonest first',
  defer: true,
  flags: ['Ephemeral'],
  cmd: cmd => guildOnly(cmd, PermissionFlagsBits.BanMembers)
    .addIntegerOption(option => option.setName('page').setDescription('Page of scheduled unbans').setMinValue(1)),
  async execute(interaction) {
    const { member, guild, options } = interaction;
    if (!member.permissions.has('BanMembers')) {
      await interaction.editReply('You need the Ban Members permission.');
      return;
    }

    const page = options.getInteger('page') ?? 1;
    const offset = (page - 1) * pageSize;
    if (!Number.isSafeInteger(offset) || offset < 0) {
      await interaction.editReply('Choose a valid page number starting at 1.');
      return;
    }
    const rows = await db.select({ userId: temporaryBans.userId, expiresAt: temporaryBans.expiresAt })
      .from(temporaryBans)
      .where(eq(temporaryBans.guildId, guild.id))
      .orderBy(asc(temporaryBans.expiresAt), asc(temporaryBans.userId))
      .limit(pageSize + 1).offset(offset);
    if (!rows.length) {
      await interaction.editReply(page === 1 ? 'No automatic unbans are scheduled in this server.'
        : 'There are no scheduled unbans on this page. Use /tempbans to return to page 1.');
      return;
    }

    const lines = [`**Scheduled unbans · Page ${page}**`];
    for (const { userId, expiresAt } of rows.slice(0, pageSize)) {
      const time = Math.floor(expiresAt.getTime() / 1000);
      const status = expiresAt.getTime() <= Date.now() ? 'Pending removal' : `<t:${time}:R>`;
      lines.push(`<@${userId}> (\`${userId}\`) · <t:${time}:f> · ${status}`);
    }
    if (rows.length > pageSize) lines.push(`\nNext page — \`/tempbans page:${page + 1}\``);
    await interaction.editReply({ content: lines.join('\n'), allowedMentions: { parse: [] } });
  },
};
