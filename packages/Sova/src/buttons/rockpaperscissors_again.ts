import rematch from '~/util/fun/rematch';
import createRPS from '~/util/fun/rockpaperscissors';

export const rockpaperscissors_again = rematch('rockpaperscissors', 'Rock Paper Scissors', createRPS);
