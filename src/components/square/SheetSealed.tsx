// A square someone sealed as a surprise for whoever is holding this phone: their
// hint, and a panel of foil over the real words.
import { useRef } from 'react';
import type { FxPoint } from '@/components/fx/fx';
import type { Square } from '@/types';
import { ScratchPanel } from './ScratchPanel';

interface SheetSealedProps {
  square: Square;
  /** The foil is off. `at` is the middle of the panel on screen, for the burst of ink. */
  onRevealed: (at: FxPoint | null) => void;
  /** Shown when the author handed their own phone over: takes it back without scratching. */
  onKeepSealed?: () => void;
}

export function SheetSealed({ square, onRevealed, onKeepSealed }: SheetSealedProps) {
  const panel = useRef<HTMLDivElement>(null);
  const hint = (square.teaser ?? '').trim();
  const title = (square.title ?? '').trim();

  const revealed = () => {
    const box = panel.current?.getBoundingClientRect();
    onRevealed(box ? { x: box.left + box.width / 2, y: box.top + Math.min(box.height, 210) / 2 } : null);
  };

  return (
    <div className="animate-fade-in">
      <p className="t-teaser mt-1">{hint || 'No hint. Brave.'}</p>
      <p className="t-caption mt-4 text-ink-soft">Scratch it when you're both ready to find out.</p>
      <div ref={panel} className="mt-2">
        <ScratchPanel onRevealed={revealed}>
          <p className="t-title break-words">{title}</p>
          {hint && <p className="t-teaser">{hint}</p>}
        </ScratchPanel>
      </div>
      {onKeepSealed && (
        <button type="button" className="btn btn-plain -ml-1" onClick={onKeepSealed}>
          Keep it sealed
        </button>
      )}
    </div>
  );
}
