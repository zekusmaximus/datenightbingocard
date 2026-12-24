// The words and the order of things in the big moments. Pure, so the copy can be
// tested: house rules apply here as everywhere (count what was gained, never what is left).
import { GRID_SIZE, type BingoLine } from '@/lib/bingo';
import { bingoCall, lineName, numberWord } from '@/lib/cardCopy';

export const FULL_HOUSE_CALL = 'Full house';
export const FULL_HOUSE_SUBTITLE = 'the whole card';

/**
 * What the caller shouts for these lines: "Bingo!", "Double bingo!". `together` is
 * false when the lines were finished by different daubs (while this phone was closed):
 * then it is simply a bingo.
 */
export function callFor(lines: readonly BingoLine[], together = true): string {
  return bingoCall(together ? Math.max(1, lines.length) : 1);
}

/** Under the call: "the middle row", "two lines at once", or just "two lines". */
export function subtitleFor(lines: readonly BingoLine[], together = true): string {
  if (lines.length === 0) return '';
  if (lines.length === 1) return lineName(lines[0]);
  return together ? `${numberWord(lines.length)} lines at once` : `${numberWord(lines.length)} lines`;
}

/**
 * "Jeff daubed it." Empty when this phone does not know who the other person is.
 * `several` when more than one daub is being credited.
 */
export function creditFor(name: string, several = false): string {
  const trimmed = name.trim();
  return trimmed === '' ? '' : `${trimmed} daubed ${several ? 'them' : 'it'}.`;
}

/**
 * A line or a full house on another card than the one on screen: "Jeff finished the
 * middle row on the 2026 card." Said in a slip that names the card, because a call as
 * big as the screen would seem to be about the card under it. `who` is empty when there
 * is no telling.
 */
export function elsewhereMessage(who: string, year: number, lines: readonly BingoLine[], full: boolean): string {
  const name = who.trim();
  if (full) return name === '' ? `The whole ${year} card is finished.` : `${name} finished the whole ${year} card.`;
  const what = `${subtitleFor(lines, false)} on the ${year} card`;
  if (name !== '') return `${name} finished ${what}.`;
  return `${upperFirst(what)} ${lines.length === 1 ? 'is' : 'are'} finished.`;
}

/** A sealed square the other person opened. */
export function unsealedMessage(name: string): string {
  const trimmed = name.trim();
  return trimmed === '' ? 'One was scratched open.' : `${trimmed} scratched one open.`;
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The slip shown when the other person daubed while this phone was closed. `titles`
 * has one entry per freshly daubed square; an empty string where the words are not
 * known or must stay hidden.
 */
export function whileAwayMessage(titles: readonly string[]): string {
  if (titles.length === 0) return '';
  if (titles.length === 1) {
    const title = titles[0].trim().replace(/[.!?]+$/, '');
    return title === '' ? 'One date was daubed while you were away.' : `While you were away: ${title}.`;
  }
  return `${upperFirst(numberWord(titles.length))} dates were daubed while you were away.`;
}

/**
 * Breaks a call over two lines where it has more than one word, as evenly as it can,
 * so it can be set as big as the screen allows: "Double bingo!" becomes two lines.
 */
export function callLines(call: string): string[] {
  const words = call.trim().split(/\s+/);
  if (words.length < 2) return [call.trim()];
  let best = 1;
  let bestGap = Infinity;
  for (let i = 1; i < words.length; i++) {
    const gap = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/**
 * The order ink lands on the little card in the moment: each finished line in its
 * drawing order, one line after another, no cell twice.
 */
export function inkOrder(lines: readonly BingoLine[]): number[] {
  const order: number[] = [];
  for (const line of lines) {
    for (const cell of line.cells) if (!order.includes(cell)) order.push(cell);
  }
  return order;
}

/** For a full house: every cell, rippling outward from where the last daub landed. */
export function rippleOrder(from: number | null): number[] {
  const origin = from ?? Math.floor((GRID_SIZE * GRID_SIZE) / 2);
  const row = Math.floor(origin / GRID_SIZE);
  const col = origin % GRID_SIZE;
  const distance = (cell: number) => Math.hypot(Math.floor(cell / GRID_SIZE) - row, (cell % GRID_SIZE) - col);
  return Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, cell) => cell).sort((a, b) => distance(a) - distance(b) || a - b);
}
