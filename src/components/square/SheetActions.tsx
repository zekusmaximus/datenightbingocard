// What the "more" button on a square opens: a short list of plain verbs.
import { Sheet } from '@/components/Sheet';
import { cn } from '@/lib/utils';
import type { SheetActionSet } from './SheetMode';

export type SheetAction = 'edit' | 'seal' | 'unseal' | 'put-up-next' | 'take-off-up-next' | 'hand-over' | 'clear' | 'lift';

interface SheetActionsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The square's heading, as the sheet shows it. */
  title: string;
  actions: SheetActionSet;
  /** The other person's name, for "Seal it for Ashley". */
  otherName: string;
  onPick: (action: SheetAction) => void;
}

function Row({ label, hint, danger = false, onPick }: { label: string; hint: string; danger?: boolean; onPick: () => void }) {
  return (
    <li className="border-t-2 border-hall first:border-t-0">
      <button
        type="button"
        onClick={onPick}
        className="flex min-h-[64px] w-full flex-col items-start justify-center py-2.5 text-left transition-transform duration-press ease-press active:scale-[0.99]"
      >
        <span className={cn('t-heading', danger ? 'text-danger' : 'text-hall')}>{label}</span>
        <span className="t-caption mt-1 text-ink-soft">{hint}</span>
      </button>
    </li>
  );
}

export function SheetActions({ open, onOpenChange, title, actions, otherName, onPick }: SheetActionsProps) {
  const them = otherName || 'them';
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title} description="What you can do with this square.">
      <ul>
        {actions.edit && <Row label="Edit the idea" hint="The date, the hint, the plan, the labels." onPick={() => onPick('edit')} />}
        {actions.seal && (
          <Row
            label={`Seal it for ${them}`}
            hint={`${otherName || 'They'} sees foil and your hint until they scratch it.`}
            onPick={() => onPick('seal')}
          />
        )}
        {actions.unseal && <Row label="Unseal it" hint={`The foil comes off. ${otherName || 'They'} can read it.`} onPick={() => onPick('unseal')} />}
        {actions.handOver && (
          <Row label={`Let ${them} scratch it on this phone`} hint={`Hand ${them} this phone.`} onPick={() => onPick('hand-over')} />
        )}
        {actions.upNext === 'put' && <Row label="Put it up next" hint="It waits under the card as the next date." onPick={() => onPick('put-up-next')} />}
        {actions.upNext === 'take' && (
          <Row label="Take it off up next" hint="It stays on the card. Nothing is up next." onPick={() => onPick('take-off-up-next')} />
        )}
        {actions.lift && <Row label="Lift the daub" hint="The ink comes off. Your photos and lines stay." onPick={() => onPick('lift')} />}
        {actions.clear && <Row label="Clear this square" hint="The idea goes. The square is blank again." danger onPick={() => onPick('clear')} />}
      </ul>
    </Sheet>
  );
}
