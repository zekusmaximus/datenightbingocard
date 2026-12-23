// "Whose phone is this?" Asked when a phone is on a card but has not said which of the
// two people it belongs to. The card needs to know, to say who wrote an idea and to
// keep a surprise from the person it is for.
import { useEffect, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { Sheet } from '@/components/Sheet';
import { notify } from '@/lib/notify';
import { openingDecision } from '@/lib/skin';
import { cn } from '@/lib/utils';
import { useActiveBoard, useCard, useMyPersona } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import { personaName, type Persona } from '@/types';

const WHY = 'So the card knows who wrote what, and who a surprise is for.';
const PEOPLE: Persona[] = ['a', 'b'];

export function WhoIsHolding() {
  const phase = useCard((s) => s.phase);
  const board = useActiveBoard();
  const persona = useMyPersona(board?.id);
  const openingSeen = usePrefs((s) => s.openingSeen);
  const { pathname } = useLocation();
  // Closed without an answer: ask again the next time the app is opened, not before.
  const [closed, setClosed] = useState(false);
  const [saving, setSaving] = useState(false);
  // The sheet's content mounts a beat after `open` turns true, so it is tracked as state.
  const [body, setBody] = useState<HTMLDivElement | null>(null);

  // The opening is a show and nothing interrupts it. While one is waiting, the home
  // route either hands over to it or asks this same question itself, full screen;
  // either way the sheet stays down, including in the instant before the address changes.
  const homeHasIt = pathname === '/' && board !== null && openingDecision(board, openingSeen, persona) !== 'no';
  const open = phase === 'ready' && board !== null && persona === null && !closed && pathname !== '/opening' && !homeHasIt;

  // The sheet does not take focus by itself, and the page behind it is hidden from
  // screen readers while it is up. Focus goes to the sheet as a whole, not to a name:
  // a focus ring on one of the two would look like a suggestion.
  useEffect(() => {
    body?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
  }, [body]);

  const choose = async (who: Persona) => {
    if (!board || saving) return;
    setSaving(true);
    try {
      await useCard.getState().setPersona(board.id, who);
      // Answered. Even if this phone's place on the card has not loaded yet, do not ask twice.
      setClosed(true);
    } catch (error) {
      notify.error(error);
    } finally {
      setSaving(false);
    }
  };

  // With swipe-to-dismiss off, vaul ignores the sheet's own close button too. Events
  // inside the sheet still bubble here through React, so the close is caught on the way:
  // any button that is not one of the two names is the sheet's close button.
  const onClick = (event: MouseEvent) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (button && !body?.contains(button)) setClosed(true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') setClosed(true);
  };

  const names = board ? PEOPLE.map((who) => personaName(board, who)) : [];
  const stacked = names.some((name) => name.length > 10);

  return (
    <div className="contents" onClick={onClick} onKeyDown={onKeyDown}>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) setClosed(true);
        }}
        // The last two words stay together when the title wraps.
        title={'Whose phone is\u00a0this?'}
        description={WHY}
        dismissible={false}
      >
        <div ref={setBody}>
          <p className="t-body">{WHY}</p>
          <div className={cn('mt-5 grid gap-3', stacked ? 'grid-cols-1' : 'grid-cols-2')}>
            {PEOPLE.map((who, i) => (
              <button
                key={who}
                type="button"
                className="btn btn-printed min-h-[4.5rem] min-w-0 px-3 text-[1.625rem] leading-[1.05] [overflow-wrap:anywhere]"
                disabled={saving}
                onClick={() => void choose(who)}
              >
                {names[i]}
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  );
}
