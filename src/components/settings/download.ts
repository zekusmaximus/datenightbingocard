// Making a copy of the card to keep: one JSON file of everything, and the photos. The
// names come from ./copy; handing the files over is src/lib/saveFile.ts.
import { exportCards, signPhotoUrls } from '@/data/api';
import { toDay } from '@/lib/dates';
import { exportFileName, type NamedPhoto } from './copy';

/** Every card, square, photo record and envelope as one JSON file. */
export async function everythingFile(): Promise<File> {
  const data = await exportCards();
  // That next year's card has been started, and by whom, is not for a file the other person can open.
  const boards = data.boards.map(({ next_started_at: _at, next_started_by: _by, ...board }) => board);
  // The real day, not the rehearsal clock: a backup's name should say when it was made.
  const name = exportFileName(toDay(new Date()));
  return new File([JSON.stringify({ ...data, boards }, null, 2)], name, { type: 'application/json' });
}

/**
 * Fetches each photo at full size, one after another. A photo that cannot be fetched is
 * counted and left out. Throws only if the links themselves cannot be made.
 */
export async function photoFiles(
  items: readonly NamedPhoto[],
  options: { onProgress?: (index: number) => void; signal?: AbortSignal } = {},
): Promise<{ files: File[]; failed: number }> {
  const links = await signPhotoUrls(items.map((item) => item.photo.storage_path));
  const files: File[] = [];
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
      const blob = await response.blob();
      files.push(new File([blob], item.name, { type: blob.type || 'image/jpeg' }));
    } catch {
      if (options.signal?.aborted) break;
      failed += 1;
    }
  }
  return { files, failed };
}
