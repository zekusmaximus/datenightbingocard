// The show's own controls, on top of whatever is playing: the sound switch and the way
// out ("Skip", as a rule) in the top right, and a quiet, real button at the foot for
// moving on (the whole screen is a tap target too, but a button is what a keyboard or a
// screen reader needs). On a phone held sideways, a word about that in the top left.
import { forwardRef } from 'react';

/** What the controls sit on: last year's cream or newsprint, then night, pink and hall blue. */
export type Tone = 'cream' | 'paper' | 'night' | 'pink' | 'blue';

interface ShowChromeProps {
  tone: Tone;
  sound: boolean;
  onSound: () => void;
  /** The way out of the show. */
  leave: { label: string; onLeave: () => void };
  /** Null on the cover, which has its own button. */
  go: { ready: boolean; onGo: () => void } | null;
}

export const ShowChrome = forwardRef<HTMLButtonElement, ShowChromeProps>(function ShowChrome({ tone, sound, onSound, leave, go }, goRef) {
  return (
    <>
      <p className="op-chrome op-turn" data-tone={tone}>
        Turn the phone upright.
      </p>

      {/* Well apart: reaching for the sound must not end the show. */}
      <div className="op-chrome absolute right-2 z-30 flex items-center gap-5" data-tone={tone} style={{ top: 'calc(var(--safe-top) + 0.25rem)' }}>
        <button
          type="button"
          className="op-plain"
          aria-pressed={sound}
          onClick={(event) => {
            event.stopPropagation();
            onSound();
          }}
        >
          {sound ? 'Sound on' : 'Sound off'}
        </button>
        <button
          type="button"
          className="op-plain"
          onClick={(event) => {
            event.stopPropagation();
            leave.onLeave();
          }}
        >
          <span className="-mb-[0.25em] max-w-[44vw] truncate pb-[0.25em]">{leave.label}</span>
        </button>
      </div>

      {go && (
        <div
          className="op-chrome pointer-events-none absolute inset-x-0 z-30 flex justify-center"
          data-tone={tone}
          style={{ bottom: 'calc(var(--safe-bottom) + 0.5rem)' }}
        >
          <button
            ref={goRef}
            type="button"
            className="op-go pointer-events-auto"
            // Not `disabled`: a button that keeps focus between beats is easier to follow by keyboard.
            aria-disabled={!go.ready}
            onClick={(event) => {
              event.stopPropagation();
              if (go.ready) go.onGo();
            }}
          >
            Tap to go on.
          </button>
        </div>
      )}
    </>
  );
});
