// The words and file names the settings page works out from the card. Pure functions.
import { STORAGE_LIMIT_BYTES } from '@/lib/cards';
import { isValidDay, toDay } from '@/lib/dates';
import type { Photo, Square } from '@/types';

const MB = 1024 * 1024;

/** One line about whether this phone and the server agree. */
export function stepStatus({ offline, unsent }: { offline: boolean; unsent: number }): string {
  const waiting = unsent === 1 ? '1 change waiting to be sent.' : `${unsent} changes waiting to be sent.`;
  if (unsent > 0) return offline ? `No connection. ${waiting}` : waiting;
  return offline ? 'No connection. Showing the saved copy.' : 'Up to date.';
}

/** "0.4 MB of 250 MB used." A storage fact, not a score. */
export function storageLine(bytes: number, limit: number = STORAGE_LIMIT_BYTES): string {
  const total = `${Math.round(limit / MB)} MB`;
  const used = Math.max(0, bytes) / MB;
  if (used === 0) return `0 MB of ${total} used.`;
  if (used < 0.05) return `Less than 0.1 MB of ${total} used.`;
  const shown = used < 9.95 ? used.toFixed(1) : String(Math.round(used));
  return `${shown} MB of ${total} used.`;
}

/** How much of the bar to fill, 0 to 1. */
export function storageFraction(bytes: number, limit: number = STORAGE_LIMIT_BYTES): number {
  if (limit <= 0 || bytes <= 0) return 0;
  return Math.min(1, bytes / limit);
}

/** "Ashley's". */
export function possessive(name: string): string {
  return `${name.trim()}'s`;
}

/** `day` is a local calendar day, YYYY-MM-DD. */
export function exportFileName(day: string): string {
  return `date-bingo-${day}.json`;
}

/** "Museum, late!" becomes "museum-late": safe in a file name on any phone or computer. */
export function slugify(text: string | null | undefined, max = 40): string {
  const slug = (text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= max) return slug;
  const cut = slug.slice(0, max);
  const lastHyphen = cut.lastIndexOf('-');
  return (lastHyphen > max / 2 ? cut.slice(0, lastHyphen) : cut).replace(/-+$/g, '');
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

export function photoExtension(photo: Pick<Photo, 'mime' | 'storage_path'>): string {
  const known = EXTENSIONS[photo.mime.toLowerCase()];
  if (known) return known;
  const fromPath = /\.([a-z0-9]{2,5})$/i.exec(photo.storage_path)?.[1]?.toLowerCase();
  return fromPath === 'jpeg' ? 'jpg' : (fromPath ?? 'jpg');
}

export interface NamedPhoto {
  photo: Photo;
  name: string;
}

/**
 * A file name for every photo: the day of the date, what the date was, and a counter,
 * like "2027-03-14-museum-late-1.jpg". Sorted by name, so a folder of them reads as
 * the year did. `isHidden` says which squares' words this phone must not see: a
 * sealed square's title stays out of file names too.
 */
export function photoFileNames(
  photos: readonly Photo[],
  squares: readonly Square[],
  isHidden: (square: Square) => boolean = () => false,
): NamedPhoto[] {
  const byId = new Map(squares.map((s) => [s.id, s]));
  const counts = new Map<string, number>();
  const inOrder = [...photos].sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at) || a.id.localeCompare(b.id));
  const named = inOrder.map((photo) => {
    const square = byId.get(photo.square_id);
    const dateDay = square?.completed_at?.slice(0, 10);
    // `uploaded_at` is an instant, so reading it as a Date and taking the local day is right.
    const day = isValidDay(dateDay) ? dateDay : toDay(new Date(photo.uploaded_at));
    const what = !square
      ? 'date'
      : isHidden(square)
        ? 'surprise'
        : slugify(square.title) || (square.is_free ? 'free-space' : 'date');
    const base = `${day}-${what}`;
    const n = (counts.get(base) ?? 0) + 1;
    counts.set(base, n);
    return { photo, name: `${base}-${n}.${photoExtension(photo)}` };
  });
  return named.sort((a, b) => a.name.localeCompare(b.name));
}

/** What to say once the photos have been saved, or some of them have. */
export function savedPhotosText(saved: number, failed: number): string {
  if (saved === 0 && failed === 0) return 'There are no photos to save yet.';
  if (saved === 0) return "Couldn't fetch the photos. Check your connection and try again.";
  const done = saved === 1 ? 'Saved 1 photo.' : `Saved ${saved} photos.`;
  if (failed === 0) return done;
  return `${done} ${failed} couldn't be fetched. Check your connection and try again.`;
}
