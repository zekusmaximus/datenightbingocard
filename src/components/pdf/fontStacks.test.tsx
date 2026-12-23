import { fileURLToPath } from 'node:url';
import { Document, Page, Text, renderToBuffer } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import { fontStack, loadFontStacks } from './fontStacks';

const files = fileURLToPath(new URL('../../../node_modules/@fontsource/', import.meta.url));
const cut = (alphabet: string) => ({
  regular: `${files}nunito/files/nunito-${alphabet}-400-normal.woff`,
  italic: `${files}nunito/files/nunito-${alphabet}-400-italic.woff`,
  bold: `${files}nunito/files/nunito-${alphabet}-600-normal.woff`,
});

/** The fonts inside a PDF, by name and without the random prefix every subset gets. */
const embedded = (pdf: Buffer) => [...new Set([...pdf.toString('latin1').matchAll(/\/BaseFont \/[A-Z]{6}\+(\S+)/g)].map((m) => m[1]))].sort();

describe('type in the memory book', () => {
  it('embeds every alphabet as a font of its own, so each letter keeps its shape', async () => {
    const family = fontStack('Under Test', { regular: 400, bold: 600 }, ['latin', 'latin-ext', 'vietnamese'].map(cut));
    await loadFontStacks();
    const book = (words: string) =>
      renderToBuffer(
        <Document>
          <Page style={{ fontFamily: family, fontWeight: 600 }}>
            <Text>{words}</Text>
          </Page>
        </Document>,
      );
    expect(embedded(await book('Ferry day trip'))).toEqual(['UnderTest-600']);
    expect(embedded(await book('Pierogi in \u0141\u00F3d\u017A, then ph\u1EDF'))).toEqual(['UnderTest-600', 'UnderTest2-600', 'UnderTest3-600']);
  });
});
