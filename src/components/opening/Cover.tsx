// The cover: last year's paper, nearly empty. Two lines and one button.
import type { CSSProperties } from 'react';

interface CoverProps {
  lines: readonly [string, string];
  /** The type has arrived: the lines can be set. */
  typeReady: boolean;
  /** Everything the show needs is in hand: the button can be pressed. */
  ready: boolean;
  onOpen: () => void;
}

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

export function Cover({ lines, typeReady, ready, onOpen }: CoverProps) {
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
      )}
    </div>
  );
}
