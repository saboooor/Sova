import rematch from '~/util/fun/rematch';
import createTicTacToe from '~/util/fun/tictactoe';

export const tictactoe_again = rematch('tictactoe', 'Tic Tac Toe', createTicTacToe);
