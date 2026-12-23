// Making the memory book in the browser: fetch the photos and hand them to the PDF code
// (loaded only now). Saving the file is src/lib/saveFile.ts.
import { signPhotoUrls } from '@/data/api';
import { DataError } from '@/data/errors';
import type { Board, Persona, Photo, Square } from '@/types';
import { bookContent, bookPhotoPaths, type BookImage } from './bookContent';

/** Plenty for a photo half an A4 page wide at print resolution, and it keeps the file small. */
const MAX_EDGE = 1800;
const PHOTO_TIMEOUT_MS = 20_000;

export interface MadeBook {
  file: File;
  /** Photos that belong in the book but could not be fetched. */
  missing: number;
}

async function decode(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() };
  }
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

/**
 * One photo as a JPEG data URL. Going through a canvas means the page gets a format
 * the PDF engine can read, the right way up, whatever was stored.
 */
async function readPhoto(url: string): Promise<BookImage> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), PHOTO_TIMEOUT_MS);
  let blob: Blob;
  try {
    const response = await fetch(url, { signal: abort.signal });
    if (!response.ok) throw new Error(`photo ${response.status}`);
    blob = await response.blob();
  } finally {
    window.clearTimeout(timer);
  }
  const picture = await decode(blob);
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(picture.width, picture.height));
    const width = Math.max(1, Math.round(picture.width * scale));
    const height = Math.max(1, Math.round(picture.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(picture.source, 0, 0, width, height);
    const src = canvas.toDataURL('image/jpeg', 0.88);
    // An iPhone has a budget for canvases and does not hand it back by itself.
    canvas.width = 0;
    canvas.height = 0;
    if (!src.startsWith('data:image/jpeg')) throw new Error('no jpeg');
    return { src, width, height };
  } finally {
    picture.done();
  }
}

/**
 * Makes the book for one card.
 *
 * `knownUrls` are the photo links the app already holds. They are the fallback when
 * fresh ones cannot be signed (no signal): a photo this phone has already shown is
 * usually still in its cache under the old link.
 */
export async function makeBook(
  board: Board,
  squares: readonly Square[],
  photos: readonly Photo[],
  persona: Persona | null,
  knownUrls: Readonly<Record<string, string>>,
): Promise<MadeBook> {
  const content = bookContent(board, squares, photos, persona);
  const paths = bookPhotoPaths(content);

  let urls: Readonly<Record<string, string>> = knownUrls;
  if (paths.length > 0) {
    try {
      urls = { ...knownUrls, ...(await signPhotoUrls(paths)) };
    } catch {
      urls = knownUrls;
    }
  }

  // One at a time: gentler on a phone's memory than twenty large pictures at once.
  const images: Record<string, BookImage> = {};
  for (const path of paths) {
    const url = urls[path];
    if (!url) continue;
    try {
      images[path] = await readPhoto(url);
    } catch {
      // A photo that will not load is left out; the book is still made, and says so.
    }
  }

  try {
    const { makeMemoryBook } = await import('./memory-book-pdf');
    const pdf = await makeMemoryBook(content, images);
    return {
      file: new File([pdf], content.fileName, { type: 'application/pdf' }),
      missing: paths.filter((path) => !images[path]).length,
    };
  } catch (error) {
    throw new DataError('unknown', "Couldn't make the book. Check your connection and try again.", error);
  }
}
