import { ApplicationCommandOptionType, InteractionContextType, PermissionsBitField, SlashCommandBuilder, type APIApplicationCommandOption } from 'discord.js';
import type { LoadedCommand } from '~/lists/Objects';

export function commandName(input: string) {
  return input.trim().replace(/^\//, '').toLowerCase();
}

function usage(path: string, description: string, options: APIApplicationCommandOption[]): string {
  const subcommands = options.filter(option =>
    option.type === ApplicationCommandOptionType.Subcommand || option.type === ApplicationCommandOptionType.SubcommandGroup,
  );
  if (subcommands.length) {
    return [
      `**/${path}** — ${description}`,
      ...subcommands.map(sub => usage(`${path} ${sub.name}`, sub.description, sub.options ?? [])),
    ].join('\n\n');
  }

  const args = options.map(option => option.required ? `<${option.name}>` : `[${option.name}]`);
  const signature = [`/${path}`, ...args].join(' ');
  return [
    `\`${signature}\` — ${description}`,
    ...options.map(option => `- **${option.name}** — ${option.description}`),
  ].join('\n');
}

export function commandHelp(command: LoadedCommand) {
  const builder = new SlashCommandBuilder();
  command.cmd?.(builder);
  const options = builder.options.map(option => option.toJSON());
  const lines = [usage(command.name, command.description, options)];
  if (options.length) lines.push('-# `<required>` · `[optional]`');
  if (builder.contexts?.length === 1 && builder.contexts[0] === InteractionContextType.Guild) {
    lines.push('Available in servers only.');
  }
  if (builder.default_member_permissions) {
    const permissions = new PermissionsBitField(BigInt(builder.default_member_permissions)).toArray();
    const labels = permissions.map(permission => permission.replace(/([a-z])([A-Z])/g, '$1 $2'));
    lines.push(`Default member permissions — ${labels.join(', ') || 'Administrator'}`);
  }
  return lines.join('\n');
}
