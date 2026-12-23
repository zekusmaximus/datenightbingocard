// The memory book's type. Fontsource splits every font by alphabet, so a family here is
// a stack of files: a letter the first one lacks (the \u0142 in "z\u0142oty", the \u1EDF in "ph\u1EDF")
// is taken from the next.
//
// Part of the PDF code: import it only from there (see memory-book-pdf.tsx).
import { Font } from '@react-pdf/renderer';

export interface FontFiles {
  regular: string;
  italic: string;
  bold: string;
}
export interface FontWeights {
  regular: number;
  bold: number;
}

const stacks: { part: string; weights: FontWeights }[] = [];

/** Registers one family. What it returns goes into a style as its `fontFamily`. */
export function fontStack(name: string, weights: FontWeights, files: readonly FontFiles[]): string[] {
  return files.map(({ regular, italic, bold }, i) => {
    const part = i === 0 ? name : `${name} ${i + 1}`;
    Font.register({
      family: part,
      fonts: [
        { src: regular, fontWeight: weights.regular },
        { src: italic, fontWeight: weights.regular, fontStyle: 'italic' },
        { src: bold, fontWeight: weights.bold },
      ],
    });
    stacks.push({ part, weights });
    return part;
  });
}

/**
 * Loads every registered file. Call it before making a document.
 *
 * The engine takes two fonts with the same PostScript name for one and the same, and the
 * files of a stack all carry the name of the font they were cut from. Left like that, the
 * second file's letters are drawn with the first file's shapes: "\u0141\u00F3d\u017A" comes out as other
 * letters altogether. So each file gets a name of its own here.
 */
export async function loadFontStacks(): Promise<void> {
  await Promise.all(
    stacks.flatMap(({ part, weights }) =>
      [
        { fontWeight: weights.regular, fontStyle: 'normal' as const },
        { fontWeight: weights.regular, fontStyle: 'italic' as const },
        { fontWeight: weights.bold, fontStyle: 'normal' as const },
      ].map(async (style) => {
        const source = Font.getFont({ fontFamily: part, ...style });
        await source.load();
        if (!source.data) throw new Error(`${part} did not load`);
        const name = `${part.replace(/ /g, '')}-${style.fontWeight}${style.fontStyle === 'italic' ? 'Italic' : ''}`;
        Object.defineProperty(source.data, 'postscriptName', { value: name, configurable: true });
      }),
    ),
  );
}
