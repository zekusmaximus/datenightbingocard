// The app's only pictograms. Words come first: every action is a plain verb, and
// anything else that wants an icon gets the ball. These four are the exceptions:
// solid hall blue, 24px grid, 2.5px square-ended strokes to match Big Shoulders.
import type { SVGProps } from 'react';

export type GlyphName = 'back' | 'close' | 'more' | 'camera';

const PATHS: Record<GlyphName, JSX.Element> = {
  back: <path d="M14.5 5 7.5 12l7 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  more: (
    <>
      <path d="M4.5 12h.01M12 12h.01M19.5 12h.01" strokeWidth="3.4" />
    </>
  ),
  camera: (
    <>
      <path d="M3.5 8h4l1.6-2.5h5.8L16.5 8h4v11h-17z" />
      <path d="M12 16.2a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8z" />
    </>
  ),
};

interface GlyphProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: GlyphName;
  size?: number;
}

export function Glyph({ name, size = 24, ...rest }: GlyphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
