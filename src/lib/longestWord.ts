// How wide the longest word of a title is. No word on a square is broken or cut off: the
// styles (.tile-title, .kept-tile-title, and .op-cell-title in the opening) set the title no
// larger than this word allows.

/** How much of an em a letter takes in print, rounded up. */
interface Widths {
  named: [letters: string, em: number][];
  others: number;
}

const WIDTHS = {
  /** Big Shoulders at its small optical size, on this year's card. */
  hall: {
    named: [['mwMW', 0.8], ['N&', 0.6], ['aceksvxyz-', 0.47], ['frt', 0.36], ["ijlI'’.,", 0.25]],
    others: 0.5,
  },
  /** Nunito, on last year's. */
  nunito: {
    named: [['W', 1.12], ['mwM', 0.88], ['ADGHNOQUV&', 0.78], ['BCKPRSTXYZ', 0.68], ['aekvxy', 0.55], ['csz-', 0.48], ['frt', 0.37], ["ijlI'’.,", 0.31]],
    others: 0.6,
  },
} satisfies Record<string, Widths>;

/** In em. A line can also break after a dash, so a word ends there too. */
export function longestWord(title: string, type: keyof typeof WIDTHS = 'hall'): number {
  const { named, others }: Widths = WIDTHS[type];
  const letterWidth = (letter: string) => named.find(([letters]) => letters.includes(letter))?.[1] ?? others;
  const words = title.match(/[^\s–—-]+[–—-]?/g) ?? [];
  const widths = words.map((word) => [...word].reduce((sum, letter) => sum + letterWidth(letter), 0));
  return Math.round(Math.max(1, ...widths) * 100) / 100;
}
