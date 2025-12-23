import { cn } from '@/lib/utils';
import { HeartStamp } from './HeartStamp';
import type { Square } from '@/stores/boardStore';

interface BingoSquareProps {
  square: Square;
  onClick: () => void;
}

export function BingoSquare({ square, onClick }: BingoSquareProps) {
  const isEmpty = square.status === 'empty';
  const isCompleted = square.status === 'completed';

  return (
    <button
      onClick={onClick}
      className={cn(
        'bingo-square group relative',
        isEmpty && 'text-muted-foreground',
        isCompleted && 'bg-heart-light/20'
      )}
    >
      {/* Heart stamp overlay for completed */}
      {isCompleted && <HeartStamp size="lg" />}

      {/* Content */}
      <div className="relative z-10 flex flex-col items-center justify-center w-full h-full p-1 overflow-hidden">
        {isEmpty ? (
          <>
            <span className="text-lg font-display opacity-40">???</span>
            <span className="text-[10px] opacity-40 mt-0.5">Tap to add</span>
          </>
        ) : (
          <>
            <span
              className={cn(
                'text-xs font-semibold leading-tight line-clamp-2 text-center',
                isCompleted && 'text-foreground'
              )}
            >
              {square.title}
            </span>
            {square.teaser && (
              <span className="text-[10px] text-muted-foreground leading-tight line-clamp-1 mt-0.5 text-center">
                {square.teaser}
              </span>
            )}
          </>
        )}
      </div>
    </button>
  );
}
