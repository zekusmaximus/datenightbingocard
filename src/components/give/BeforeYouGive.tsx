// "Before you give it": the card as it stands, as a short tally. A count is printed in
// the margin like a call number; a yes is a blot, a not-yet is a ball. Each group of
// facts is one link to where they are changed, named by the line under it.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Ball } from '@/components/ink/Ball';
import { MiniBlot } from '@/components/ink/Blot';
import type { Fact, FactGroup } from './facts';

function Margin({ fact }: { fact: Fact }) {
  if (typeof fact.mark === 'number') {
    return <span className="t-numeral w-9 flex-none text-right text-[1.625rem] text-hall">{fact.mark}</span>;
  }
  return (
    // As tall as one line of the text beside it, so the mark sits on the first line.
    <span aria-hidden="true" className="flex h-[1.5675rem] w-9 flex-none items-center justify-end self-start">
      {fact.mark === 'blot' ? <MiniBlot seed={`fact-${fact.id}`} className="h-[18px] w-[18px]" /> : <Ball size={17} />}
    </span>
  );
}

const GROUP = 'block w-full py-1.5 text-left transition-transform duration-press ease-press active:scale-[0.97]';

interface BeforeYouGiveProps {
  groups: FactGroup[];
  /** Jump to the line field further down the page. */
  onLine: () => void;
}

export function BeforeYouGive({ groups, onLine }: BeforeYouGiveProps) {
  return (
    <section aria-labelledby="before-heading">
      <h2 id="before-heading" className="t-heading">
        Before you give it
      </h2>
      <ul className="mt-2">
        {groups.map((group) => {
          const body: ReactNode = (
            <>
              {group.facts.map((fact) => (
                <span key={fact.id} className="flex items-baseline gap-3 py-[3px]">
                  <Margin fact={fact} />
                  <span className="t-body min-w-0 flex-1 text-ink">
                    {fact.text}
                    {fact.aside && <span className="t-caption mt-0.5 block italic text-ink-soft">{fact.aside}</span>}
                  </span>
                </span>
              ))}
              <span className="t-label ml-12 mt-0.5 block text-hall">{group.link.label}</span>
            </>
          );
          return (
            <li key={group.id}>
              {'to' in group.link ? (
                <Link to={group.link.to} className={GROUP}>
                  {body}
                </Link>
              ) : (
                <button type="button" onClick={onLine} className={GROUP}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
