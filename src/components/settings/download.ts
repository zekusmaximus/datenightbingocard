// Saving a copy of the card to the phone: one JSON file of everything, and the photos
// one by one. Browser-only; the names come from ./copy.
import { exportCards, signPhotoUrls } from '@/data/api';
import { toDay } from '@/lib/dates';
import { exportFileName, type NamedPhoto } from './copy';

/** Hands a file to the browser's own downloads. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The download reads the link after the click returns, so let go of it a little later.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Every card, square, photo record and envelope as one JSON file. Resolves with the file's name. */
export async function downloadEverything(): Promise<string> {
  const data = await exportCards();
  // The real day, not the rehearsal clock: a backup's name should say when it was made.
  const name = exportFileName(toDay(new Date()));
  saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), name);
  return name;
}

/** Browsers drop downloads that arrive in a burst, so each photo gets a moment. */
const PAUSE_MS = 400;

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * Fetches each photo at full size and saves it under its name, one after another.
 * A photo that cannot be fetched is counted and skipped; the rest still save.
 * Throws only if the links themselves cannot be made.
 */
export async function downloadPhotos(
  items: readonly NamedPhoto[],
  options: { onProgress?: (index: number) => void; signal?: AbortSignal } = {},
): Promise<{ saved: number; failed: number }> {
  const links = await signPhotoUrls(items.map((item) => item.photo.storage_path));
  let saved = 0;
  let failed = 0;
  for (let i = 0; i < items.length; i += 1) {
    if (options.signal?.aborted) break;
    const item = items[i];
    options.onProgress?.(i + 1);
    try {
      const url = links[item.photo.storage_path];
      if (!url) throw new Error('no link');
      const response = await fetch(url, { signal: options.signal });
      if (!response.ok) throw new Error(`status ${response.status}`);
      saveBlob(await response.blob(), item.name);
      saved += 1;
    } catch {
      if (options.signal?.aborted) break;
      failed += 1;
    }
    if (i < items.length - 1) await pause(PAUSE_MS);
  }
  return { saved, failed };
}
