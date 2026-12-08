import { ApplicationIntegrationType, InteractionContextType, type SlashCommandBuilder } from 'discord.js';

export default function guildOnly(cmd: SlashCommandBuilder, permissions?: bigint) {
  cmd.setContexts(InteractionContextType.Guild).setIntegrationTypes(ApplicationIntegrationType.GuildInstall);
  if (permissions !== undefined) cmd.setDefaultMemberPermissions(permissions);
  return cmd;
}
