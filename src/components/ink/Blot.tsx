// A dauber blot: the flat, wet mark of something that happened.
//
// Each blot's outline is drawn from a seed (usually the square's id), so it has its
// own shape and keeps it on every phone and every visit. The ink is laid over the
// paper with multiply blending, the way real dauber ink sits on newsprint: whatever
// is printed underneath stays readable through it.
import { useId, useMemo } from 'react';
import { blotOffset, blotPath, blotSpecks, hashSeed } from '@/lib/ink';
import { cn } from '@/lib/utils';

export const INK_PINK = '#FF3D9A';
/** Id of the shared duotone filter drawn by <InkDefs />. */
export const INK_DUOTONE_FILTER = 'ink-duotone';

/**
 * Shared SVG definitions, mounted once at the top of the app.
 *
 * The duotone filter turns any photo into the card's own two inks: shadows in night
 * ink, mid-tones in dauber pink, highlights in pale pink. Whatever the photos look
 * like, the sheet stays one printed object.
 */
export function InkDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <filter id={INK_DUOTONE_FILTER} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feColorMatrix type="saturate" values="0" />
          {/* Lift the mid-tones a little: evening photos are dark. */}
          <feComponentTransfer>
            <feFuncR type="gamma" exponent="0.72" />
            <feFuncG type="gamma" exponent="0.72" />
            <feFuncB type="gamma" exponent="0.72" />
          </feComponentTransfer>
          {/* Three stops per channel: #15123F, #FF3D9A, #FFE6F2. */}
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.082 1 1" />
            <feFuncG type="table" tableValues="0.071 0.239 0.902" />
            <feFuncB type="table" tableValues="0.247 0.604 0.949" />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}

interface BlotProps {
  /** Anything stable: a square id, "tally-3", a rung name. */
  seed: string | number;
  /** Radius as a share of the box (0 to 50). 40 leaves room for the specks. */
  radius?: number;
  /** Ink color. Pink unless there is a reason. */
  color?: string;
  /** Lay the ink over what is behind it (multiply). Off for blots on dark or colored grounds. */
  multiply?: boolean;
  /** Draw the flecks thrown outside the blot. */
  specks?: boolean;
  /** Play the bloom once, as the ink lands. */
  bloom?: boolean;
  className?: string;
  /** For screen readers; omit for decoration. */
  label?: string;
}

function toSeed(seed: string | number): number {
  return typeof seed === 'number' ? seed : hashSeed(seed);
}

export function Blot({ seed, radius = 40, color = INK_PINK, multiply = true, specks = true, bloom = false, className, label }: BlotProps) {
  const gradientId = useId();
  const shape = useMemo(() => {
    const n = toSeed(seed);
    const { dx, dy } = blotOffset(n);
    const cx = 50 + dx;
    const cy = 50 + dy;
    return { d: blotPath(n, cx, cy, radius), specks: blotSpecks(n, cx, cy, radius) };
  }, [seed, radius]);

  return (
    <svg
      viewBox="0 0 100 100"
      className={cn('pointer-events-none block h-full w-full overflow-visible', multiply && 'ink-multiply', bloom && 'animate-bloom', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <defs>
        {/* Thinner in the middle, pooled at the rim: how a pressed dauber dries. */}
        <radialGradient id={gradientId} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={color} stopOpacity="0.8" />
          <stop offset="0.82" stopColor={color} stopOpacity="0.84" />
          <stop offset="0.94" stopColor={color} stopOpacity="1" />
          <stop offset="1" stopColor={color} stopOpacity="0.96" />
        </radialGradient>
      </defs>
      <path d={shape.d} fill={`url(#${gradientId})`} />
      {specks &&
        shape.specks.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={color} opacity={0.85} />)}
    </svg>
  );
}

interface PhotoBlotProps {
  seed: string | number;
  /** A signed link to the photo (thumbnail size is plenty). */
  src: string;
  radius?: number;
  className?: string;
  bloom?: boolean;
}

/**
 * A photo seen through a blot, printed in the card's two inks (see InkDefs). The
 * full-color photo lives on the square's sheet.
 */
export function PhotoBlot({ seed, src, radius = 41, className, bloom = false }: PhotoBlotProps) {
  const clipId = useId();
  const shape = useMemo(() => {
    const n = toSeed(seed);
    const { dx, dy } = blotOffset(n);
    return { d: blotPath(n, 50 + dx, 50 + dy, radius), specks: blotSpecks(n, 50 + dx, 50 + dy, radius) };
  }, [seed, radius]);

  return (
    <svg
      viewBox="0 0 100 100"
      className={cn('pointer-events-none block h-full w-full overflow-visible', bloom && 'animate-bloom', className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={shape.d} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="100" height="100" fill={INK_PINK} />
        <image
          // Before href: Safari starts asking as soon as it has one, and would ask again.
          crossOrigin="anonymous"
          href={src}
          width="100"
          height="100"
          preserveAspectRatio="xMidYMid slice"
          filter={`url(#${INK_DUOTONE_FILTER})`}
        />
      </g>
      {shape.specks.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={INK_PINK} opacity={0.85} />
      ))}
    </svg>
  );
}

/** A row of small blots: the tally under the card. */
export function MiniBlot({ seed, className, color = INK_PINK }: { seed: string | number; className?: string; color?: string }) {
  const d = useMemo(() => blotPath(toSeed(seed), 50, 50, 44, { points: 10, jitter: 0.08 }), [seed]);
  return (
    <svg viewBox="0 0 100 100" className={cn('block h-[18px] w-[18px] flex-none', className)} aria-hidden="true" focusable="false">
      <path d={d} fill={color} opacity={0.92} />
    </svg>
  );
}
