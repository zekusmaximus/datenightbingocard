// A bingo ball: something that has not happened yet. The caller's ball is white with
// a hall-blue letter; the New Year's ball is pink.
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface BallProps {
  /** Diameter in pixels. */
  size?: number;
  pink?: boolean;
  /** What is printed on it: a letter, a number, "G 51". */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Sways gently, like a ball waiting at the top of its pole. */
  sway?: boolean;
  label?: string;
}

export function Ball({ size = 64, pink = false, children, className, style, sway = false, label }: BallProps) {
  return (
    <span
      className={cn('ball', pink && 'ball-pink', sway && 'origin-top animate-sway', className)}
      style={{ width: size, height: size, fontSize: size * 0.53, ...style }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {children}
    </span>
  );
}

/** A ball with a call number on it: the letter small above the number, as on a real ball. */
export function CallBall({ letter, number, size = 64, pink = false, className }: { letter: string; number?: number; size?: number; pink?: boolean; className?: string }) {
  return (
    <Ball size={size} pink={pink} className={className} label={number === undefined ? letter : `${letter} ${number}`}>
      {number === undefined ? (
        letter
      ) : (
        <span className="flex flex-col items-center leading-none">
          <span style={{ fontSize: size * 0.24, fontWeight: 800, letterSpacing: '0.02em' }}>{letter}</span>
          <span style={{ fontSize: size * 0.42, marginTop: -size * 0.02 }}>{number}</span>
        </span>
      )}
    </Ball>
  );
}
