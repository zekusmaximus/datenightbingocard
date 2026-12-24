// The memory book itself: a keepsake on US Letter paper in last year's cream and burgundy,
// whatever year the card is from. The book is not the app.
//
// This file pulls in the PDF engine, which is large. Nothing may import it except
// through `import('./memory-book-pdf')` (see downloadMemoryBook.ts): the file's name is
// the chunk's name, and the build keeps that chunk out of what is installed up front.
import { Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View, pdf } from '@react-pdf/renderer';
import cormorant500Italic from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff?url';
import cormorant500 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-normal.woff?url';
import cormorant700 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff?url';
import nunito400Italic from '@fontsource/nunito/files/nunito-latin-400-italic.woff?url';
import nunito400 from '@fontsource/nunito/files/nunito-latin-400-normal.woff?url';
import nunito600 from '@fontsource/nunito/files/nunito-latin-600-normal.woff?url';
import cormorantExt500Italic from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-ext-500-italic.woff?url';
import cormorantExt500 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-ext-500-normal.woff?url';
import cormorantExt700 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-ext-700-normal.woff?url';
import cormorantViet500Italic from '@fontsource/cormorant-garamond/files/cormorant-garamond-vietnamese-500-italic.woff?url';
import cormorantViet500 from '@fontsource/cormorant-garamond/files/cormorant-garamond-vietnamese-500-normal.woff?url';
import cormorantViet700 from '@fontsource/cormorant-garamond/files/cormorant-garamond-vietnamese-700-normal.woff?url';
import nunitoExt400Italic from '@fontsource/nunito/files/nunito-latin-ext-400-italic.woff?url';
import nunitoExt400 from '@fontsource/nunito/files/nunito-latin-ext-400-normal.woff?url';
import nunitoExt600 from '@fontsource/nunito/files/nunito-latin-ext-600-normal.woff?url';
import nunitoViet400Italic from '@fontsource/nunito/files/nunito-vietnamese-400-italic.woff?url';
import nunitoViet400 from '@fontsource/nunito/files/nunito-vietnamese-400-normal.woff?url';
import nunitoViet600 from '@fontsource/nunito/files/nunito-vietnamese-600-normal.woff?url';
import { BINGO_LETTERS } from '@/lib/bingo';
import { fitInside, type BookCell, type BookContent, type BookEntry, type BookImage } from './bookContent';
import { fontStack, loadFontStacks } from './fontStacks';

// Type ships with the app (static .woff files; the engine reads neither variable fonts
// nor woff2), so the book never depends on somebody else's URL staying put.
const SERIF = fontStack('Cormorant Garamond', { regular: 500, bold: 700 }, [
  { regular: cormorant500, italic: cormorant500Italic, bold: cormorant700 },
  { regular: cormorantExt500, italic: cormorantExt500Italic, bold: cormorantExt700 },
  { regular: cormorantViet500, italic: cormorantViet500Italic, bold: cormorantViet700 },
]);
const SANS = fontStack('Nunito', { regular: 400, bold: 600 }, [
  { regular: nunito400, italic: nunito400Italic, bold: nunito600 },
  { regular: nunitoExt400, italic: nunitoExt400Italic, bold: nunitoExt600 },
  { regular: nunitoViet400, italic: nunitoViet400Italic, bold: nunitoViet600 },
]);
// Their words are never broken with a hyphen they did not write. Only what a square of the
// printed card could not hold may be broken: three places joined by slashes, or a pasted
// link. It breaks after a slash or a hyphen of their own, and only a part without either
// is cut in two. The empty pieces in between are what keeps a hyphen from being printed.
const LONGEST_WHOLE_WORD = 17;
const LONGEST_PART = 14;
Font.registerHyphenationCallback((word) => {
  if (word.length <= LONGEST_WHOLE_WORD) return [word];
  const parts = word.match(/[^/-]*[/-]+|[^/-]+/gu) ?? [word];
  const pieces = parts.flatMap((part) => (part.length <= LONGEST_PART ? [part] : (part.match(/.{1,10}/gsu) ?? [part])));
  return pieces.flatMap((piece) => [piece, '']).slice(0, -1);
});

const CREAM = '#FDF8F6';
const BURGUNDY = '#8B2942';
const ROSE = '#C77B8B';
const BLUSH = '#F9ECEE';
const INK = '#3B2A24';
const SOFT = '#6F5C52';
const RULE = '#E6D9D2';

const MARGIN = 56;
const PAPER = 'LETTER';
const PAPER_WIDTH = 612;
const CONTENT = PAPER_WIDTH - MARGIN * 2;
const CELL = 92;

const HEART = 'M50 82 C22 62 12 46 12 33 C12 21 21 13 31 13 C39 13 46 17 50 24 C54 17 61 13 69 13 C79 13 88 21 88 33 C88 46 78 62 50 82 Z';

const styles = StyleSheet.create({
  page: { backgroundColor: CREAM, padding: MARGIN, paddingBottom: MARGIN + 18, fontFamily: SANS, fontSize: 11, color: INK },
  frame: { position: 'absolute', top: 26, left: 26, right: 26, bottom: 26, borderWidth: 0.75, borderColor: ROSE },
  centered: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },

  coverTitle: { marginTop: 26, fontFamily: SERIF, fontWeight: 700, fontSize: 44, lineHeight: 1.08, color: BURGUNDY, textAlign: 'center' },
  shortRule: { width: 56, height: 0.75, marginVertical: 22, backgroundColor: ROSE },
  coverNames: { fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 24, color: INK, textAlign: 'center' },
  coverYear: { marginTop: 10, fontFamily: SERIF, fontWeight: 700, fontSize: 30, color: BURGUNDY },
  coverFoot: { fontFamily: SANS, fontSize: 10.5, color: SOFT, textAlign: 'center' },

  heading: { fontFamily: SERIF, fontWeight: 700, fontSize: 30, lineHeight: 1.1, color: BURGUNDY, textAlign: 'center' },
  subheading: { marginTop: 6, fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 15, color: SOFT, textAlign: 'center' },
  letters: { marginTop: 30, flexDirection: 'row', alignSelf: 'center' },
  letter: { width: CELL, fontFamily: SERIF, fontWeight: 700, fontSize: 30, color: BURGUNDY, textAlign: 'center' },
  grid: { marginTop: 8, alignSelf: 'center', borderTopWidth: 0.75, borderLeftWidth: 0.75, borderColor: ROSE },
  row: { flexDirection: 'row' },
  cell: {
    width: CELL,
    height: CELL,
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 0.75,
    borderBottomWidth: 0.75,
    borderColor: ROSE,
    backgroundColor: '#FFFFFF',
  },
  cellHappened: { backgroundColor: BLUSH },
  cellMark: { position: 'absolute', top: (CELL - 62) / 2, left: (CELL - 62) / 2 },
  cellTitle: { fontSize: 10, lineHeight: 1.25, textAlign: 'center', color: INK, maxLines: 6, textOverflow: 'ellipsis' },
  cellTitleHappened: { fontWeight: 600 },

  when: { fontFamily: SANS, fontWeight: 600, fontSize: 10.5, color: SOFT },
  entryTitle: { marginTop: 6, fontFamily: SERIF, fontWeight: 700, fontSize: 32, lineHeight: 1.08, color: BURGUNDY },
  // The room below is for the tails of its letters.
  entryTitleLarge: { marginBottom: 7, fontSize: 46, lineHeight: 1.04 },
  teaser: { marginTop: 8, fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 16, lineHeight: 1.3, color: SOFT },
  rating: { marginTop: 12, flexDirection: 'row' },
  ratingHeart: { marginRight: 4 },
  photos: { marginTop: 22, alignItems: 'center' },
  print: { padding: 7, paddingBottom: 16, backgroundColor: '#FFFFFF', borderWidth: 0.75, borderColor: RULE },
  // Two phones adding photos at the same moment can leave more on a date than one row holds.
  smallPrints: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  smallPrint: { marginTop: 12, marginHorizontal: 6 },
  quote: { marginTop: 18, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: ROSE },
  quoteText: { fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 17, lineHeight: 1.32, color: INK },
  quoteName: { marginTop: 4, fontFamily: SANS, fontWeight: 600, fontSize: 9.5, color: SOFT },
  notesLabel: { marginTop: 22, fontFamily: SANS, fontWeight: 600, fontSize: 9.5, color: BURGUNDY },
  notes: { marginTop: 5, fontFamily: SANS, fontSize: 11.5, lineHeight: 1.6, color: INK },
  notesNext: { marginTop: 9 },
  footer: { position: 'absolute', left: MARGIN, right: MARGIN, bottom: 34, fontFamily: SANS, fontSize: 8.5, color: SOFT, textAlign: 'center' },

  dedication: { marginTop: 28, maxWidth: 380, fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 25, lineHeight: 1.3, color: INK, textAlign: 'center' },
  dedicationFrom: { fontFamily: SERIF, fontWeight: 700, fontSize: 18, color: BURGUNDY, textAlign: 'center' },
  dedicationGiven: { marginTop: 8, fontFamily: SANS, fontSize: 10.5, color: SOFT, textAlign: 'center' },
});

/** The mark is drawn, never typed: a glyph the font lacks would print as an empty box. */
function HeartMark({ size, color, opacity = 1 }: { size: number; color: string; opacity?: number }) {
  return (
    <Svg viewBox="12 13 76 69" style={{ width: size, height: (size * 69) / 76 }}>
      <Path d={HEART} fill={color} fillOpacity={opacity} />
    </Svg>
  );
}

function Cover({ content }: { content: BookContent }) {
  return (
    <Page size={PAPER} style={styles.page}>
      <View style={styles.frame} fixed />
      <View style={styles.centered}>
        <HeartMark size={30} color={ROSE} />
        <Text style={styles.coverTitle}>{content.title}</Text>
        <View style={styles.shortRule} />
        <Text style={styles.coverNames}>{content.names}</Text>
        {/* A title usually says it already. */}
        {!content.title.includes(String(content.year)) && <Text style={styles.coverYear}>{content.year}</Text>}
      </View>
      <Text style={styles.coverFoot}>The memory book</Text>
    </Page>
  );
}

function Cell({ cell }: { cell: BookCell }) {
  return (
    <View style={cell.happened ? [styles.cell, styles.cellHappened] : styles.cell}>
      {cell.happened && (
        <View style={styles.cellMark}>
          <HeartMark size={62} color={ROSE} opacity={0.42} />
        </View>
      )}
      {cell.title !== '' && <Text style={cell.happened ? [styles.cellTitle, styles.cellTitleHappened] : styles.cellTitle}>{cell.title}</Text>}
    </View>
  );
}

function CardPage({ content }: { content: BookContent }) {
  const rows: BookCell[][] = [];
  for (let i = 0; i < content.cells.length; i += 5) rows.push(content.cells.slice(i, i + 5));
  return (
    <Page size={PAPER} style={styles.page}>
      <View style={styles.centered}>
        <Text style={styles.heading}>The card</Text>
        <Text style={styles.subheading}>
          {content.names}, {content.year}
        </Text>
        <View style={styles.letters}>
          {BINGO_LETTERS.map((letter) => (
            <Text key={letter} style={styles.letter}>
              {letter}
            </Text>
          ))}
        </View>
        <View style={styles.grid}>
          {rows.map((row, i) => (
            <View key={i} style={styles.row}>
              {row.map((cell) => (
                <Cell key={cell.position} cell={cell} />
              ))}
            </View>
          ))}
        </View>
      </View>
      <Footer content={content} />
    </Page>
  );
}

function Footer({ content }: { content: BookContent }) {
  return (
    <Text style={styles.footer} fixed>
      {content.title}
    </Text>
  );
}

function Rating({ value, centered }: { value: number; centered: boolean }) {
  return (
    <View style={centered ? [styles.rating, { justifyContent: 'center' }] : styles.rating}>
      {[1, 2, 3, 4, 5].map((step) => (
        <View key={step} style={styles.ratingHeart}>
          <HeartMark size={13} color={step <= value ? BURGUNDY : RULE} />
        </View>
      ))}
    </View>
  );
}

function Print({ image, maxWidth, maxHeight }: { image: BookImage; maxWidth: number; maxHeight: number }) {
  const size = fitInside(image.width, image.height, maxWidth - 14, maxHeight - 23);
  return (
    <View style={styles.print}>
      <Image src={image.src} style={{ width: size.width, height: size.height }} />
    </View>
  );
}

function EntryPage({ content, entry, images }: { content: BookContent; entry: BookEntry; images: Record<string, BookImage> }) {
  // Only the photos that actually arrived: one that failed to load is simply not in the book.
  const prints = entry.photos.flatMap((photo) => (images[photo.path] ? [images[photo.path]] : []));
  const [first, ...others] = prints;
  // With no photo the words are the page: set large, in the middle of it.
  const wordsOnly = prints.length === 0 && entry.notes.length < 700;
  const text = wordsOnly ? ({ textAlign: 'center' } as const) : {};

  const body = (
    <>
      {wordsOnly && (
        <View style={{ alignItems: 'center', marginBottom: 22 }}>
          <HeartMark size={26} color={ROSE} />
        </View>
      )}
      {entry.when !== '' && <Text style={[styles.when, text]}>{entry.when}</Text>}
      <Text style={wordsOnly ? [styles.entryTitle, styles.entryTitleLarge, text] : styles.entryTitle}>{entry.title}</Text>
      {entry.aside !== '' && <Text style={[styles.teaser, text]}>{entry.aside}</Text>}
      {entry.teaser !== '' && <Text style={[styles.teaser, text]}>{entry.teaser}</Text>}
      {entry.rating !== null && <Rating value={entry.rating} centered={wordsOnly} />}
      {first && (
        <View style={styles.photos} wrap={false}>
          {/* So high that a title of two rows and a line from each of them still fit on the page. */}
          <Print image={first} maxWidth={CONTENT} maxHeight={others.length > 0 ? 250 : 380} />
          {others.length > 0 && (
            <View style={styles.smallPrints}>
              {others.map((image, i) => (
                <View key={i} style={styles.smallPrint}>
                  <Print image={image} maxWidth={(CONTENT - 24) / 2} maxHeight={130} />
                </View>
              ))}
            </View>
          )}
        </View>
      )}
      {entry.lines.map((line) =>
        wordsOnly ? (
          // (Text that is centered in itself starts at the left of whatever its neighbor makes wider.)
          <View key={line.who} style={{ marginTop: 20, alignItems: 'center' }} wrap={false}>
            <Text style={[styles.quoteText, text]}>
              {'\u201C'}
              {line.text}
              {'\u201D'}
            </Text>
            <Text style={[styles.quoteName, text]}>{line.name}</Text>
          </View>
        ) : (
          <View key={line.who} style={styles.quote} wrap={false}>
            <Text style={styles.quoteText}>
              {'\u201C'}
              {line.text}
              {'\u201D'}
            </Text>
            <Text style={styles.quoteName}>{line.name}</Text>
          </View>
        ),
      )}
      {entry.notes !== '' && (
        <>
          <Text style={[styles.notesLabel, text]} minPresenceAhead={40}>
            Notes
          </Text>
          {/* A paragraph each: a blank line set as text makes the engine reach for a font of its own. */}
          {entry.notes.split(/\n{2,}/).map((paragraph, i) => (
            <Text key={i} style={i === 0 ? [styles.notes, text] : [styles.notes, styles.notesNext, text]}>
              {paragraph}
            </Text>
          ))}
        </>
      )}
    </>
  );

  return (
    <Page size={PAPER} style={styles.page}>
      {wordsOnly ? <View style={[styles.centered, { paddingHorizontal: 24 }]}>{body}</View> : body}
      <Footer content={content} />
    </Page>
  );
}

function BackPage({ content }: { content: BookContent }) {
  if (!content.dedication) return null;
  return (
    <Page size={PAPER} style={styles.page}>
      <View style={styles.frame} fixed />
      <View style={styles.centered}>
        <HeartMark size={26} color={ROSE} />
        <Text style={styles.dedication}>
          {'\u201C'}
          {content.dedication.text}
          {'\u201D'}
        </Text>
        <View style={styles.shortRule} />
        <Text style={styles.dedicationFrom}>{content.dedication.giver}</Text>
        <Text style={styles.dedicationGiven}>{content.dedication.given}</Text>
      </View>
    </Page>
  );
}

export function MemoryBook({ content, images }: { content: BookContent; images: Record<string, BookImage> }) {
  return (
    <Document title={`${content.title}: the memory book`} author={content.names} creator="Date Bingo">
      <Cover content={content} />
      <CardPage content={content} />
      {content.entries.map((entry) => (
        <EntryPage key={entry.id} content={content} entry={entry} images={images} />
      ))}
      <BackPage content={content} />
    </Document>
  );
}

/** Draws the book. `images` holds the photos that could be loaded, keyed by where they are stored. */
export async function makeMemoryBook(content: BookContent, images: Record<string, BookImage>): Promise<Blob> {
  await loadFontStacks();
  return pdf(<MemoryBook content={content} images={images} />).toBlob();
}
