// The way in: what a phone shows when it is on no card yet.
//
//   the ball   the year it is, waiting at the top of its pole
//   the code   join the card your partner's phone is on
//   the rule   under it, much smaller: start a card when neither of you has one
//
// Nothing here looks like a card. An empty grid on a phone that should have joined one
// is how a couple ends up writing ideas on two different cards.
import { useLayoutEffect, useState } from 'react';
import { ClockStrip } from '@/components/ClockStrip';
import { Ball } from '@/components/ink/Ball';
import { JoinForm } from '@/components/join/JoinForm';
import { StartCardSheet } from '@/components/join/StartCardSheet';
import { defaultCardYear } from '@/components/join/newCard';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { yearDigits } from '@/lib/cardCopy';
import { now } from '@/lib/clock';
import { useCard } from '@/stores/card';

export default function WelcomeScreen() {
  const notice = useCard((s) => s.notice);
  const reduced = useReducedMotion();
  const [starting, setStarting] = useState(false);
  const [today] = useState(now);

  // On a small screen this page is scrolled for its last button. The card begins at its top.
  useLayoutEffect(() => () => window.scrollTo(0, 0), []);

  return (
    <div className="on-night min-h-dvh">
      <ClockStrip className="bg-ink" />
      <main
        className="app-column flex min-h-dvh flex-col px-6"
        style={{ paddingTop: 'calc(var(--safe-top) + 2.75rem)', paddingBottom: 'calc(var(--safe-bottom) + 0.5rem)' }}
      >
        {/* On a tall phone the spare room is shared out, a third above and two thirds below. */}
        <div className="flex-1" />
        <div className="flex flex-col items-center text-center">
          <Ball size={96} pink sway={!reduced}>
            {/* As on the splash: a card for the year to come may still be a secret. */}
            {yearDigits(today.getFullYear())}
          </Ball>
          <h1 className="t-title mt-7">Date Bingo</h1>
          <p className="t-teaser mt-2 text-balance">A year of dates for two, played as a bingo card.</p>
        </div>

        {notice && (
          <p role="status" className="t-body mt-7 border-2 border-white px-3 py-2.5">
            {notice}
          </p>
        )}

        <JoinForm className="mt-8" />

        <div className="min-h-10 flex-[2]" />

        <hr className="rule" />
        <div className="flex flex-wrap items-center justify-center gap-x-3 pt-1 text-center">
          <p className="t-caption">Neither of you has a card yet?</p>
          <button type="button" className="btn btn-plain text-[1.0625rem]" onClick={() => setStarting(true)}>
            Start a new card
          </button>
        </div>
      </main>

      <StartCardSheet open={starting} onOpenChange={setStarting} year={defaultCardYear(today)} />
    </div>
  );
}
