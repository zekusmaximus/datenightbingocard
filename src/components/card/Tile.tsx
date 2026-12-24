// One square of the card.
//
//   blank      a dotted ring and "Add an idea", or "Jeff is writing" while the other person is
//   idea       the title, in night ink on newsprint
//   one to go  the same, with a dashed pink ring: daubing it finishes a line
//   sealed     foil: someone wrote it as a surprise for you
//   done       the title under a blot of dauber ink
//   done+photo the photo seen through the blot
//   free space halftone ground, a blot and the year: the night the card was opened
import { memo, type CSSProperties } from 'react';
import { Blot, PhotoBlot } from '@/components/ink/Blot';
import { Foil } from '@/components/ink/Foil';
import { callNumber } from '@/lib/callNumbers';
import { yearDigits } from '@/lib/cardCopy';
import { isSealedByMe, isSealedFor } from '@/lib/cards';
import { formatDay } from '@/lib/dates';
import { longestWord } from '@/lib/longestWord';
import { cn } from '@/lib/utils';
import type { Persona, Square } from '@/types';

export interface TileProps {
  square: Square;
  year: number;
  /** Which person this phone is; decides what a sealed square shows. */
  persona: Persona | null;
  /** The name of whoever wrote the square, for "Sealed by Jeff". */
  authorName: string;
  /** Blank, and the other person has the form open on it: say so, and never what they write. */
  beingWritten: boolean;
  /** Daubing this square would finish a line. */
  oneToGo: boolean;
  /** The caller picked this one. */
  upNext: boolean;
  /** Signed link to the square's first photo (thumbnail), if it has one. */
  photoUrl?: string;
  /** Ink landed just now: play the bloom. */
  freshInk: boolean;
  /** Let this sealed square glint now and then. */
  glint?: boolean;
  /**
   * Last year's ink came through the paper here: a date happened on this position of
   * last year's card. Drawn in the paper's own tone, never in pink.
   */
  watermark?: 'heart' | 'blot' | null;
  onOpen: (square: Square) => void;
}

const HEART_PATH =
  'M50 82 C22 62 12 46 12 33 C12 21 21 13 31 13 C39 13 46 17 50 24 C54 17 61 13 69 13 C79 13 88 21 88 33 C88 46 78 62 50 82 Z';

function describe(square: Square, props: TileProps, sealed: boolean): string {
  const call = callNumber(square.board_id, square.position).label;
  if (square.is_free) {
    return square.status === 'completed'
      ? `${call}. Free space, daubed${square.completed_at ? ` on ${formatDay(square.completed_at)}` : ''}.`
      : `${call}. Free space. Not daubed yet.`;
  }
  if (sealed) return `${call}. Sealed${props.authorName ? ` by ${props.authorName}` : ''}. Open to find out.`;
  if (square.status === 'empty') {
    return props.beingWritten && props.authorName ? `${call}. ${props.authorName} is writing in this square.` : `${call}. Blank square. Add an idea.`;
  }
  const title = square.title ?? '';
  if (square.status === 'completed') {
    return `${call}. ${title}. Daubed${square.completed_at ? ` on ${formatDay(square.completed_at)}` : ''}.`;
  }
  return `${call}. ${title}.${props.oneToGo ? ' One to go on this line.' : ''}${props.upNext ? ' Up next.' : ''}`;
}

function TileImpl(props: TileProps) {
  const { square, year, persona, authorName, beingWritten, oneToGo, upNext, photoUrl, freshInk, glint, watermark, onOpen } = props;
  const done = square.status === 'completed';
  const sealed = !done && isSealedFor(square, persona);
  const sealedByMe = !done && isSealedByMe(square, persona);
  const blank = square.status === 'empty' && !square.is_free;
  const title = (square.title ?? '').trim();
  const long = title.length > 26;

  return (
    <button
      type="button"
      onClick={() => onOpen(square)}
      aria-label={describe(square, props, sealed)}
      data-position={square.position}
      data-state={square.is_free ? (done ? 'free-done' : 'free') : sealed ? 'sealed' : blank ? 'blank' : done ? 'done' : 'idea'}
      className={cn(
        'paper relative flex aspect-square w-full select-none items-center justify-center overflow-hidden p-[5px] text-center',
        'transition-transform duration-press ease-press active:scale-[0.97]',
        square.is_free && 'halftone',
        // The title moves up a little to leave room for the word in the corner.
        sealedByMe && 'pb-[15px]',
      )}
    >
      {watermark && !done && !sealed && (
        <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className="pointer-events-none absolute inset-[14%] h-[72%] w-[72%] text-news-3 opacity-60">
          {watermark === 'heart' ? <path d={HEART_PATH} fill="currentColor" /> : <circle cx="50" cy="50" r="40" fill="currentColor" />}
        </svg>
      )}

      {/* One to go: a dashed pink ring behind the words. */}
      {oneToGo && !done && !sealed && (
        <span aria-hidden="true" className="absolute inset-[6px] rounded-full border-[2.5px] border-dashed border-pink opacity-75" />
      )}

      {blank && (
        <>
          <span aria-hidden="true" className="absolute inset-[8px] rounded-full border-2 border-dotted border-hall opacity-55" />
          {beingWritten && authorName ? (
            <span
              aria-hidden="true"
              className="tile-writing relative animate-fade-in"
              style={{ '--longest-word': longestWord(`${authorName} is writing`) } as CSSProperties}
            >
              {authorName} is writing
            </span>
          ) : (
            <span aria-hidden="true" className="tile-title relative font-semibold text-hall">
              Add an
              <br />
              idea
            </span>
          )}
        </>
      )}

      {!blank && !sealed && !square.is_free && (
        <span
          aria-hidden="true"
          className={cn('tile-title relative z-[1] text-ink', long && 'tile-title-long')}
          style={{ '--longest-word': longestWord(title) } as CSSProperties}
        >
          {title}
        </span>
      )}

      {sealed && (
        <Foil glint={glint} className="absolute inset-[3px] flex flex-col items-center justify-center">
          <span aria-hidden="true" className="tile-title font-extrabold">
            Sealed
          </span>
          {authorName && (
            <span aria-hidden="true" className="mt-0.5 font-hall text-[11.5px] font-semibold leading-none opacity-80">
              by {authorName}
            </span>
          )}
        </Foil>
      )}

      {/* Your own surprise: readable, under a thin wash of foil. */}
      {sealedByMe && (
        <>
          <span aria-hidden="true" className="foil pointer-events-none absolute inset-[3px] z-[2] opacity-35" />
          <span aria-hidden="true" className="absolute bottom-[3px] right-[4px] z-[3] font-hall text-[10px] font-bold leading-none text-ink/80">
            sealed
          </span>
        </>
      )}

      {/* Ink. Multiplied over the paper and the words, like the real thing. */}
      {done && !photoUrl && <Blot seed={square.id} bloom={freshInk} className="absolute inset-0 z-[2]" />}
      {done && photoUrl && <PhotoBlot seed={square.id} src={photoUrl} bloom={freshInk} className="absolute inset-0 z-[2]" />}

      {square.is_free && !(done && photoUrl) && (
        <span aria-hidden="true" className={cn('t-numeral relative z-[3] text-[30px]', done ? 'text-white' : 'text-hall')}>
          {yearDigits(year)}
        </span>
      )}

      {upNext && !done && (
        <span
          aria-hidden="true"
          className="ball absolute right-[3px] top-[3px] z-[4] h-[15px] w-[15px] text-[0px]"
        />
      )}
    </button>
  );
}

export const Tile = memo(TileImpl);
