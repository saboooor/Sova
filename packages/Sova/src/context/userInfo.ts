import { getUserInfo } from '~/util/misc/userinfo';
import { ContextMenuCommand } from '~/lists/Objects';

export const context: ContextMenuCommand<'User'> = {
  name: 'User Info',
  defer: true,
  flags: ['Ephemeral'],
  type: 'User',
  async execute(interaction, _, member) {
    try {
      await getUserInfo(member.user, interaction, member);
    }
    catch (err) { await error(err, interaction); }
  },
};