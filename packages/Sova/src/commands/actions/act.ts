import type { Command } from '~/lists/Objects';
import action from '~/util/fun/action';
import actions from '~/dict/actions.json';
import { SomeoneOption } from '~/commonOptions/someone';

export const act: Command = {
  name: Object.keys(actions),
  description: '{NAME}!',
  cmd: cmd => cmd.addStringOption(SomeoneOption),
  async execute(interaction) {
    await action(
      interaction,
      interaction.commandName as keyof typeof actions,
      interaction.options.getString('someone') ?? undefined,
    );
  },
};
