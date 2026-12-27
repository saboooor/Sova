import {
  type ButtonInteraction, ButtonBuilder, ButtonStyle, type ChatInputCommandInteraction, ContainerBuilder,
  InteractionCollector, MessageFlags, ModalBuilder, type ModalSubmitInteraction, TextInputStyle, type User,
} from 'discord.js';
import { MessageCircleQuestionMark } from '~/dict/emoji';
import runSerially from '~/util/guild/runSerially';

type Game = {
  host: User;
  guesser: User;
  limit: number;
  answer?: string;
  questions: string[];
  pending?: string;
  result?: 'won' | 'lost' | 'timeout';
};

const responses = {
  yes: { label: 'Yes', style: ButtonStyle.Success },
  no: { label: 'No', style: ButtonStyle.Danger },
  sometimes: { label: 'Sometimes', style: ButtonStyle.Secondary },
  finish: { label: 'You guessed it!', style: ButtonStyle.Primary },
};

function turn(game: Game) {
  if (!game.answer) return { player: game.host, actions: ['choose'] };
  if (game.pending) return { player: game.host, actions: Object.keys(responses) };
  return { player: game.guesser, actions: ['ask'] };
}

function control(game: Game, action: string) {
  return `questions|${game.questions.length}|${action}`;
}

function render(game: Game) {
  const { host, guesser, questions, limit, pending, result } = game;
  const { player, actions } = turn(game);
  const panel = new ContainerBuilder()
    .addSectionComponents(section => section
      .addTextDisplayComponents(text => text.setContent(`# ${MessageCircleQuestionMark.getString()} ${limit} Questions\n${host} challenged ${guesser}!`))
      .setThumbnailAccessory(thumb => thumb.setURL(player.displayAvatarURL())),
    );
  const history = questions.map((entry, i) => `**${i + 1}.** ${entry}`);
  if (pending) history.push(`**${history.length + 1}.** ${pending}`);
  if (history.length) panel.addTextDisplayComponents(text => text.setContent(history.join('\n')));

  if (result) {
    const outcome = result === 'won' ? `🎉 ${guesser} guessed it! The answer was **${game.answer}**.`
      : result === 'lost' ? `${guesser} ran out of questions.` : 'Time ran out!';
    panel.setAccentColor(0x2f3136).addTextDisplayComponents(text => text.setContent(`## Game over\n${outcome}`));
  }
  else {
    const left = limit - questions.length;
    const instruction = !game.answer ? 'choose an answer.' : pending ? 'answer the question.' : `ask a question. **${left}** left!`;
    panel.addSeparatorComponents(separator => separator)
      .addTextDisplayComponents(text => text.setContent(`${player}, ${instruction}`))
      .addActionRowComponents(row => row.addComponents(actions.map(action => {
        const button = new ButtonBuilder().setCustomId(control(game, action));
        if (action === 'choose') return button.setLabel('Choose Answer').setStyle(ButtonStyle.Secondary);
        if (action === 'ask') return button.setLabel('Ask a Question').setStyle(ButtonStyle.Primary);
        const response = responses[action as keyof typeof responses];
        return button.setLabel(response.label).setStyle(response.style);
      })));
  }
  return { components: [panel], allowedMentions: { parse: [] as [] } };
}

function prompt(customId: string, choosing: boolean) {
  const title = choosing ? 'Choose an answer' : 'Ask a question';
  return new ModalBuilder().setTitle(title).setCustomId(customId)
    .addLabelComponents(label => label.setLabel(title)
      .setTextInputComponent(input => input.setCustomId(choosing ? 'answer' : 'question')
        .setStyle(TextInputStyle.Short).setMaxLength(100)));
}

export default async function playQuestions(interaction: ChatInputCommandInteraction, guesser: User, limit: number) {
  let game: Game = { host: interaction.user, guesser, limit, questions: [] };
  const response = await interaction.reply({
    ...render(game), allowedMentions: { users: [guesser.id] }, flags: MessageFlags.IsComponentsV2, withResponse: true,
  });
  const message = response.resource?.message ?? await interaction.fetchReply();
  // Without an editable channel message, finish before the interaction token expires.
  const useToken = !message.channel || message.flags.has(MessageFlags.Ephemeral);
  const key = `questions:${message.id}`;
  // Keep the answer inside this game. Buttons and modals carry only the
  // current round and action and are collected from this message alone.
  const collector = new InteractionCollector<ButtonInteraction | ModalSubmitInteraction>(interaction.client, {
    message, time: useToken ? 14 * 60_000 : 7_200_000,
    filter: input => (input.isButton() || input.isModalSubmit()) && input.customId.startsWith('questions|'),
  });

  collector.on('collect', input => {
    collector.empty();
    void runSerially(key, async () => {
      const { player, actions } = turn(game);
      const action = actions.find(item => control(game, item) === input.customId);
      if (collector.ended || !action || input.user.id !== player.id) {
        await input.reply({ content: 'That is not your turn or the turn has ended.', flags: MessageFlags.Ephemeral });
        return;
      }

      let next: Game;
      if (action === 'choose' || action === 'ask') {
        const choosing = action === 'choose';
        if (input.isButton()) {
          await input.showModal(prompt(input.customId, choosing));
          return;
        }
        const value = input.fields.getTextInputValue(choosing ? 'answer' : 'question').trim();
        if (!value || value.length > 100) {
          await input.reply({ content: 'Enter between 1 and 100 characters.', flags: MessageFlags.Ephemeral });
          return;
        }
        next = choosing ? { ...game, answer: value } : { ...game, pending: value };
      }
      else {
        if (!input.isButton()) return;
        const reply = responses[action as keyof typeof responses].label;
        const questions = [...game.questions, `${game.pending} — **${reply}**`];
        const result = action === 'finish' ? 'won' : questions.length === limit ? 'lost' : undefined;
        next = { ...game, questions, pending: undefined, result };
      }

      if (!input.isButton() && !input.isFromMessage()) return;
      await input.update(render(next));
      game = next;
      if (game.result) {
        collector.stop('finished');
        return;
      }
      if (!useToken) collector.resetTimer({ time: 3_600_000 });
      return { next, choosing: action === 'choose' };
    }).then(async update => {
      // Notifications must not hold up the next interaction's acknowledgement.
      if (!update) return;
      if (update.choosing) {
        await input.followUp({ content: `Your answer is **${update.next.answer}**.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      }
      if (useToken || collector.ended || game !== update.next || !message.channel?.isSendable()) return;
      const notify = turn(game).player;
      const ping = await message.channel.send({ content: `${notify}`, allowedMentions: { users: [notify.id] } });
      await ping.delete();
    }).catch(err => logger.warn(err));
  });

  collector.on('end', (_, reason) => {
    if (reason !== 'time') return;
    void runSerially(key, async () => {
      if (game.result) return;
      const board = render({ ...game, result: 'timeout' });
      if (useToken) await interaction.editReply(board);
      else await message.edit(board);
    }).catch(err => logger.warn(err));
  });
  return collector;
}
