import { Command } from '~/lists/Objects';
import { getProfileTarget, getUserInfo } from '~/util/misc/userinfo';
import { UserOption } from '~/commonOptions/someone';

export const userinfo: Command = {
  description: 'Get a user\'s information',
  defer: true,
  cmd: cmd => cmd.addUserOption(UserOption),
  async execute(interaction) {
    const { user, member } = getProfileTarget(interaction);
    await getUserInfo(user, interaction, member);
  },
};
