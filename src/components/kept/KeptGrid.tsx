// Last year's sheet: the five letters in burgundy serif over a 5x5 grid with thin warm
// rules. Nothing on it counts, rings or nudges: it is a card that has been played.
import { useEffect, useState } from 'react';
import { BINGO_LETTERS } from '@/lib/bingo';
import { on } from '@/lib/bus';
import { photosOf } from '@/lib/cards';
import { useCard } from '@/stores/card';
import type { Board, Square } from '@/types';
import { KeptTile } from './KeptTile';
import { describeKeptSquare } from './kept';

interface KeptGridProps {
  board: Board;
  squares: Square[];
  onOpen: (square: Square) => void;
}

const BLOOM_MS = 700;

export function KeptGrid({ board, squares, onOpen }: KeptGridProps) {
  const photos = useCard((s) => s.photos);
  const photoUrls = useCard((s) => s.photoUrls);

  // A heart stamped a moment ago blooms once.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const off = on('daub', (e) => {
      if (e.boardId !== board.id) return;
      setFresh((prev) => new Set(prev).add(e.squareId));
      timers.push(
        setTimeout(() => {
          setFresh((prev) => {
            const next = new Set(prev);
            next.delete(e.squareId);
            return next;
          });
        }, BLOOM_MS),
      );
    });
    return () => {
      off();
      timers.forEach(clearTimeout);
    };
  }, [board.id]);

  return (
    <div className="w-full">
      <div className="grid grid-cols-5 pb-2 pt-1" aria-hidden="true">
        {BINGO_LETTERS.map((letter) => (
          <div key={letter} className="kept-letter">
            {letter}
          </div>
        ))}
      </div>

      <div
        role="group"
        aria-label={`${board.board_title}: the card`}
        className="grid grid-cols-5 gap-px overflow-hidden rounded-md border border-news-3 bg-news-3"
      >
        {squares.map((square) => {
          const first = square.status === 'completed' ? photosOf(photos, square.id)[0] : undefined;
          const path = first ? (first.thumb_path ?? first.storage_path) : null;
          return (
            <KeptTile
              key={square.id}
              square={square}
              label={describeKeptSquare(board, square)}
              photoUrl={path ? photoUrls[path] : undefined}
              fresh={fresh.has(square.id)}
              writable={!board.archived_at}
              onOpen={onOpen}
            />
          );
        })}
      </div>
    </div>
  );
}
