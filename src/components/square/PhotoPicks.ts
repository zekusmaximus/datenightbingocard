// The words and small rules around a date's photos: how many of the chosen files there
// is room for, and what each picture is called.
import { numberWord } from '@/lib/cardCopy';

export interface Picked<T> {
  /** The files to add, in the order they were chosen. */
  taken: T[];
  /** How many were chosen beyond what the date has room for. */
  leftOut: number;
}

export function takePhotos<T>(files: readonly T[], room: number): Picked<T> {
  const taken = files.slice(0, Math.max(0, Math.floor(room)));
  return { taken, leftOut: files.length - taken.length };
}

/** What to say when more photos were chosen than a date keeps. */
export function leftOutNotice(taken: number, limit: number): { message: string; description: string } {
  const message = `A date keeps up to ${limit} photos.`;
  if (taken <= 0) return { message, description: 'Remove one to add another.' };
  return { message, description: taken === 1 ? 'Adding the first one.' : `Adding the first ${numberWord(taken)}.` };
}

/** Alt text for a photo. Pass no title when this phone may not know it (a sealed square). */
export function photoAlt(title: string | null | undefined): string {
  const known = (title ?? '').trim();
  return known ? `A photo from ${known}` : 'A photo from this date';
}

/** The spoken name of one snapshot in the strip. */
export function snapshotLabel(alt: string, index: number, count: number): string {
  return count > 1 ? `${alt}, ${index + 1} of ${count}` : alt;
}

/** Read aloud while photos are on their way to the card. */
export function savingStatus(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? 'Saving the photo.' : `Saving ${numberWord(count)} photos.`;
}

/**
 * The stored photos to show while one of this strip's own uploads is in flight. A photo
 * that turns up in the store during that time is either that upload landing, whose
 * preview is already on screen, or one from the other phone. Both wait the moment it
 * takes the upload to report back, so the same picture is never shown twice.
 *
 * `before` is the ids of the photos that were there when the upload began (null when
 * nothing is in flight); `adopted` is keyed by the ids of photos this strip added.
 */
export function settledPhotos<T extends { id: string }>(
  photos: readonly T[],
  before: readonly string[] | null,
  adopted: Readonly<Record<string, unknown>>,
): T[] {
  if (!before) return [...photos];
  return photos.filter((photo) => before.includes(photo.id) || photo.id in adopted);
}
