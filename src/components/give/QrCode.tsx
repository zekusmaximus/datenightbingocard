// A QR code as crisp SVG: night ink on white, with the quiet zone a camera needs
// drawn in, so it scans from a phone held at arm's length and from a printed page.
import { useMemo } from 'react';
import { encode } from 'uqr';
import { qrPath } from './qr';

/** Modules of white on every side. The standard asks for four. */
const QUIET_ZONE = 4;

interface QrCodeProps {
  /** What the code says: a link. */
  value: string;
  /** Read aloud in place of the picture. */
  label: string;
  className?: string;
}

export function QrCode({ value, label, className }: QrCodeProps) {
  const { d, size } = useMemo(() => {
    // Medium error correction: a smudge or a crease on the printed ticket still reads.
    const qr = encode(value, { ecc: 'M', border: 0 });
    return { d: qrPath(qr.data, QUIET_ZONE), size: qr.size + QUIET_ZONE * 2 };
  }, [value]);

  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" focusable="false" className={className}>
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#15123F" />
    </svg>
  );
}
