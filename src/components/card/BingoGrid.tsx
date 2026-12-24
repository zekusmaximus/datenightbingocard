// The sheet: five header letters over a 5x5 grid of squares, with a streak of ink
// through every finished line.
import { useEffect, useMemo, useState } from 'react';
import { BINGO_LETTERS, cardProgress, type BingoLine } from '@/lib/bingo';
import { on } from '@/lib/bus';
import { WRITING_MS, photosOf, previousBoard, writingHere } from '@/lib/cards';
import { skinFor } from '@/lib/skin';
import { hashSeed, streakPath } from '@/lib/ink';
import { useCard, useMyPersona } from '@/stores/card';
import { personaName, type Board, type Persona, type Square } from '@/types';
import { Tile } from './Tile';

interface BingoGridProps {
  board: Board;
  squares: Square[];
  onOpen: (square: Square) => void;
  /** Hide the "one to go" rings and the up-next ball (used for last year's card). */
  quiet?: boolean;
}

const BLOOM_MS = 700;

/** The center of a square in a 500x500 drawing of the grid. */
function center(position: number): [number, number] {
  return [(position % 5) * 100 + 50, Math.floor(position / 5) * 100 + 50];
}

export function lineStreak(line: BingoLine, boardId: string): string {
  const points = line.cells.map(center);
  // Stop a little short of the frame at both ends.
  const [first, last] = [points[0], points[points.length - 1]];
  const dx = Math.sign(last[0] - first[0]) * 12;
  const dy = Math.sign(last[1] - first[1]) * 12;
  const trimmed = points.map((p, i) => (i === 0 ? [p[0] - dx, p[1] - dy] : i === points.length - 1 ? [p[0] + dx, p[1] + dy] : p)) as Array<[number, number]>;
  return streakPath(trimmed, 22, hashSeed(`${boardId}:${line.id}`));
}

/**
 * The blank squares the other person is writing in right now. A claim that is not renewed
 * wears off without a word from the server, so the grid looks again when the next one would.
 */
function useWriting(squares: readonly Square[], me: Persona | null): ReadonlySet<string> {
  const [look, setLook] = useState(0);
  const writing = useMemo(
    () => new Map(squares.filter((s) => writingHere(s, me, Date.now()) !== null).map((s) => [s.id, Date.parse(s.updated_at)])),
    // `look` is not read: it is what makes this run again once a claim has worn off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [squares, me, look],
  );
  useEffect(() => {
    if (writing.size === 0) return;
    const next = Math.min(...writing.values()) + WRITING_MS - Date.now();
    const timer = setTimeout(() => setLook((n) => n + 1), Math.max(1000, next + 500));
    return () => clearTimeout(timer);
  }, [writing]);
  return useMemo(() => new Set(writing.keys()), [writing]);
}

export function BingoGrid({ board, squares, onOpen, quiet = false }: BingoGridProps) {
  const photos = useCard((s) => s.photos);
  const photoUrls = useCard((s) => s.photoUrls);
  const persona = useMyPersona(board.id);
  const writing = useWriting(squares, persona);
  const boards = useCard((s) => s.boards);
  const allSquares = useCard((s) => s.squares);

  // Where last year's dates happened, their ink has come through onto this sheet.
  const lastYear = quiet ? null : previousBoard(boards, board);
  const watermarks = useMemo(() => {
    if (!lastYear) return new Set<number>();
    return new Set(allSquares.filter((s) => s.board_id === lastYear.id && s.status === 'completed').map((s) => s.position));
  }, [allSquares, lastYear]);
  const watermarkShape = lastYear && skinFor(lastYear) === '2026' ? 'heart' : 'blot';

  const progress = useMemo(() => cardProgress(squares), [squares]);
  const oneToGo = useMemo(() => new Set(quiet ? [] : progress.oneAway.map((n) => n.missing)), [progress, quiet]);

  // Squares whose ink landed a moment ago bloom once.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [freshLines, setFreshLines] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const offDaub = on('daub', (e) => {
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
    const offLines = on('lines', (e) => {
      if (e.boardId !== board.id) return;
      setFreshLines(new Set(e.lines.map((l) => l.id)));
      timers.push(setTimeout(() => setFreshLines(new Set()), 900));
    });
    return () => {
      offDaub();
      offLines();
      timers.forEach(clearTimeout);
    };
  }, [board.id]);

  // One sealed square at a time is allowed to glint.
  const glintId = useMemo(() => {
    const sealed = squares.filter((s) => s.is_surprise && !s.revealed_at && s.status !== 'completed');
    return sealed.length ? sealed[hashSeed(board.id) % sealed.length].id : null;
  }, [squares, board.id]);

  return (
    <div className="w-full" data-carried="sheet">
      <div className="grid grid-cols-5 px-3" aria-hidden="true">
        {BINGO_LETTERS.map((letter) => (
          <div key={letter} className="bingo-letter">
            {letter}
          </div>
        ))}
      </div>

      <div className="relative mx-3">
        {/* Not role="grid": Safari reads out a grid only when it has rows, and leaves these squares out. */}
        <div className="grid grid-cols-5 gap-[2px] bg-hall" role="group" data-squares="" aria-label={`${board.board_title}: the card`}>
          {squares.map((square) => {
            const first = photosOf(photos, square.id)[0];
            const path = first ? (first.thumb_path ?? first.storage_path) : null;
            return (
              <Tile
                key={square.id}
                square={square}
                year={board.year}
                persona={persona}
                authorName={personaName(board, square.author)}
                beingWritten={writing.has(square.id)}
                oneToGo={oneToGo.has(square.position)}
                upNext={!quiet && board.up_next_square_id === square.id}
                photoUrl={square.status === 'completed' && path ? photoUrls[path] : undefined}
                freshInk={fresh.has(square.id)}
                glint={square.id === glintId}
                watermark={watermarks.has(square.position) ? watermarkShape : null}
                onOpen={onOpen}
              />
            );
          })}
        </div>

        {/* A second pass of the same ink through each finished line. */}
        {progress.lines.length > 0 && (
          <svg
            viewBox="0 0 500 500"
            preserveAspectRatio="none"
            className="ink-multiply pointer-events-none absolute inset-0 z-[5] h-full w-full"
            aria-hidden="true"
            focusable="false"
          >
            {progress.lines.map((line) => (
              <path
                key={line.id}
                d={lineStreak(line, board.id)}
                fill="#FF3D9A"
                opacity={0.5}
                className={freshLines.has(line.id) ? 'animate-fade-in' : undefined}
                data-line={line.id}
              />
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
