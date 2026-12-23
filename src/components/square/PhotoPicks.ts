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

/** What to say about photos that did not get through and are waiting to go. */
export function waitingNotice(count: number): string {
  if (count <= 0) return '';
  if (count === 1) return "One photo hasn't been sent yet. It goes by itself as soon as it can.";
  const many = numberWord(count);
  return `${many.charAt(0).toUpperCase()}${many.slice(1)} photos haven't been sent yet. They go by themselves as soon as they can.`;
}
