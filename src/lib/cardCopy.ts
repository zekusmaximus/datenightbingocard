// The few words the card says about itself. House rule: count what was gained, never
// what is left. No "5 of 25", no percentages, no streaks, no days-since.
import { BINGO_LETTERS, type BingoLine, type CardProgress } from './bingo';

const ROW_NAMES = ['the top row', 'the second row', 'the middle row', 'the fourth row', 'the bottom row'];
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export function numberWord(n: number): string {
  return NUMBER_WORDS[n] ?? String(n);
}

/** "the middle row", "the G column", "a diagonal". */
export function lineName(line: BingoLine): string {
  if (line.kind === 'row') return ROW_NAMES[line.index];
  if (line.kind === 'col') return `the ${BINGO_LETTERS[line.index]} column`;
  return 'a diagonal';
}

/**
 * The tally, in words, for screen readers. On screen the blots themselves are the
 * count and no number is printed.
 */
export function tallyText(done: number): string {
  if (done === 0) return 'No ink on the card yet';
  return done === 1 ? 'One square daubed' : `${done} squares daubed`;
}

/** The italic aside beside the tally. Empty when there is nothing worth saying. */
export function statusPhrase(progress: CardProgress): string {
  if (progress.blackout) return 'Full house';
  if (progress.lineCount === 1) return 'Bingo, line one';
  if (progress.lineCount > 1) return `Bingo, ${numberWord(progress.lineCount)} lines`;
  if (progress.oneAway.length === 1) return `one to go on ${lineName(progress.oneAway[0].line)}`;
  if (progress.oneAway.length > 1) return `one to go on ${numberWord(progress.oneAway.length)} lines`;
  return '';
}

/** What is called out when lines are finished: "Bingo!", "Double bingo!". */
export function bingoCall(newLines: number): string {
  if (newLines >= 4) return 'Four at once!';
  if (newLines === 3) return 'Triple bingo!';
  if (newLines === 2) return 'Double bingo!';
  return 'Bingo!';
}

/** "Card no. 2, 2027" */
export function cardSerial(cardNumber: number, year: number): string {
  return `Card no. ${cardNumber}, ${year}`;
}

/** "Ashley & Jeff" */
export function coupleNames(board: { person_a: string; person_b: string }): string {
  return `${board.person_a} & ${board.person_b}`;
}

/** The two digits on the New Year's ball and the free space: "27". */
export function yearDigits(year: number): string {
  return String(year % 100).padStart(2, '0');
}
