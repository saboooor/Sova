import { MessageFlags } from 'discord.js';
import { UserOption } from '~/commonOptions/someone';
import type { Command } from '~/lists/Objects';
import playQuestions from '~/util/fun/questions';

export const questions: Command = {
  name: '21questions',
  description: 'Play 21 Questions',
  cooldown: 10,
  cmd: cmd => cmd.addUserOption(option => UserOption(option).setRequired(true))
    .addIntegerOption(option => option
      .setName('amount')
      .setDescription('The number of questions (default 21)')
      .setMinValue(1)
      .setMaxValue(25),
    ),
  async execute(interaction) {
    const guesser = interaction.options.getUser('user', true);
    if (guesser.bot || guesser.id === interaction.user.id) {
      await interaction.reply({ content: 'Choose another person to guess the answer.', flags: MessageFlags.Ephemeral });
      return;
    }
    await playQuestions(interaction, guesser, interaction.options.getInteger('amount') ?? 21);
  },
};
