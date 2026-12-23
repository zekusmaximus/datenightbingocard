// The shape of a snapshot: how far it leans, and how tall its picture is.
import { hashSeed, seededRandom } from '@/lib/ink';

const MIN_TILT = 1;
const MAX_TILT = 2.2;

/**
 * Degrees of tilt for a snapshot, a degree or two either way. The same seed (a photo
 * id) always gives the same lean, so a print stays where it was put down.
 */
export function snapshotTilt(seed: string): number {
  const rand = seededRandom(hashSeed(seed));
  const size = MIN_TILT + rand() * (MAX_TILT - MIN_TILT);
  const tilt = rand() < 0.5 ? -size : size;
  return Math.round(tilt * 10) / 10;
}

/** Width over height of the picture when nothing is known about the photo. */
export const DEFAULT_ASPECT = 4 / 3;
/** A phone held upright. Anything taller is cropped in the strip (never in the large view). */
const TALLEST = 3 / 4;
const WIDEST = 16 / 9;

/**
 * Width over height for a snapshot's picture: the photo's own proportions, kept within
 * what still reads as a print in a row of them.
 */
export function snapshotAspect(width: number | null | undefined, height: number | null | undefined): number {
  if (!width || !height || width <= 0 || height <= 0) return DEFAULT_ASPECT;
  const aspect = width / height;
  if (!Number.isFinite(aspect)) return DEFAULT_ASPECT;
  return Math.min(WIDEST, Math.max(TALLEST, aspect));
}
