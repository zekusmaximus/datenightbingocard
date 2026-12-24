// The cover: last year's paper, nearly empty. Two lines and one button, and on an iPhone
// a word about its sound.
import type { CSSProperties } from 'react';

interface CoverProps {
  lines: readonly [string, string];
  /** An iPhone on silent plays nothing and does not say so: mention it while they can still change it. */
  soundNote: boolean;
  /** The type has arrived: the lines can be set. */
  typeReady: boolean;
  /** Everything the show needs is in hand: the button can be pressed. */
  ready: boolean;
  onOpen: () => void;
}

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

export function Cover({ lines, soundNote, typeReady, ready, onOpen }: CoverProps) {
  return (
    <div
      className="absolute inset-0 flex flex-col px-7"
      style={{ paddingTop: 'calc(var(--safe-top) + 4rem)', paddingBottom: 'calc(var(--safe-bottom) + 1.75rem)' }}
    >
      <div className="flex-[3]" />
      {typeReady && (
        <h1>
          <span className="op-xl op-in-rise block">{lines[0]}</span>
          <span className="op-xl op-in-rise mt-2 block" style={delay(700)}>
            {lines[1]}
          </span>
        </h1>
      )}
      <div className="flex-[4]" />
      {typeReady && (
        <div className="relative">
          {soundNote && (
            <p className="op-note op-in-fade" style={delay(1900)}>
              <span>There’s sound.</span> <span>Take the phone off silent to hear it.</span>
            </p>
          )}
          <button
            type="button"
            className="op-open op-in-fade"
            style={delay(1400)}
            disabled={!ready}
            onClick={(event) => {
              event.stopPropagation();
              onOpen();
            }}
          >
            Open it
          </button>
        </div>
      )}
    </div>
  );
}
