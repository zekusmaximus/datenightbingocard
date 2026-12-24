// An envelope, drawn the way the sheet draws everything: a 2px blue outline, square
// corners, flat. Foil while its contents are not this phone's to know; plain newsprint
// once they are. The flap is one triangle hinged on the top edge: down over the seam
// when sealed, flipped up above the body when open.
import { useRef, type ReactNode } from 'react';
import { Foil } from '@/components/ink/Foil';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { cn } from '@/lib/utils';

interface EnvelopeArtProps {
  foil: boolean;
  flapUp: boolean;
  /** Let a glint cross the foil now and then (one envelope on the page is plenty). */
  glint?: boolean;
  children: ReactNode;
}

/** Height of the flap, and so of the room kept above the body for it to open into. */
const FLAP = 34;
const HALL = 'hsl(var(--hall))';
/** The flap and the foil take the same time. */
const OPENS_IN_MS = 480;

export function EnvelopeArt({ foil, flapUp, glint = false, children }: EnvelopeArtProps) {
  const reduced = useReducedMotion();
  // Foil that has been on the screen fades as the flap lifts, instead of being gone at once.
  const hadFoil = useRef(foil);
  if (foil) hadFoil.current = true;
  return (
    <div className="relative" style={{ paddingTop: FLAP }}>
      <div className="relative border-2 border-hall">
        {hadFoil.current && (
          <div className="absolute inset-0" style={{ opacity: foil ? 1 : 0, transition: reduced ? 'none' : `opacity ${OPENS_IN_MS}ms ease` }}>
            <Foil glint={glint && foil} className="absolute inset-0" />
          </div>
        )}
        {/* The seam the flap closes onto. It stays when the flap is up: the throat of an open envelope. */}
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox={`0 0 100 ${FLAP}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 top-0 w-full overflow-visible"
          style={{ height: FLAP }}
        >
          <polyline points={`0,0 50,${FLAP - 1} 100,0`} fill="none" stroke={HALL} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="relative px-4 pb-4 text-ink" style={{ paddingTop: FLAP + 8 }}>
          {children}
        </div>
      </div>
      {/* Always there, even on foil where it lies exactly on the seam, so that it can lift when the envelope opens. */}
      <svg
        aria-hidden="true"
        focusable="false"
        data-flap={flapUp ? 'up' : 'down'}
        viewBox={`0 0 100 ${FLAP}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 w-full overflow-visible"
        style={{
          top: FLAP + 1,
          height: FLAP,
          transformOrigin: '50% 0',
          transform: flapUp ? 'scaleY(-1)' : 'scaleY(1)',
          transition: reduced ? 'none' : `transform ${OPENS_IN_MS}ms var(--ease-bloom)`,
        }}
      >
        <polygon
          points={`0,0 100,0 50,${FLAP - 1}`}
          fill={foil ? 'none' : 'hsl(var(--news))'}
          stroke={HALL}
          strokeWidth="2"
          strokeLinejoin="miter"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

/** The same envelope at the size of a word, for the line on the card. Takes the text colour. */
export function EnvelopeGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 14"
      width="20"
      height="14"
      aria-hidden="true"
      focusable="false"
      className={cn('flex-none', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="1" y="1" width="18" height="12" />
      <polyline points="1,1 10,8 19,1" />
    </svg>
  );
}
