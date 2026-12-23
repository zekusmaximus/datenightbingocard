// Photos that are not stored on the server yet, kept on this phone as bytes. A picture
// taken with the camera from inside a web app is nowhere else on an iPhone, so it may not
// depend on a signal, or on the app staying open.
//
// Every function here is best effort and none of them throws: without IndexedDB (or with
// one that never answers) a photo still waits, for as long as the app stays open.

export interface StashedPhoto {
  id: string;
  boardId: string;
  squareId: string;
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
  /** When it was chosen, so they go out in that order. */
  addedAt: number;
}

/** As it lies in the database: plain bytes, because Safari has lost stored Blobs before. */
interface Row extends Omit<StashedPhoto, 'full' | 'thumb'> {
  full: ArrayBuffer;
  thumb: ArrayBuffer;
}

const DB = 'datebingo.photos';
const STORE = 'waiting';
/** Safari's database has been known to leave the first question of a session unanswered. */
const GIVE_UP_MS = 4000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('The photo store is in use.'));
  });
}

async function ask<T>(mode: IDBTransactionMode, question: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const work = (async () => {
    const db = await openDb();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = question(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), GIVE_UP_MS)))]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    work.catch(() => undefined);
  }
}

const jpeg = (bytes: ArrayBuffer) => new Blob([bytes], { type: 'image/jpeg' });

export async function stashPhoto(photo: StashedPhoto): Promise<void> {
  try {
    const row: Row = { ...photo, full: await photo.full.arrayBuffer(), thumb: await photo.thumb.arrayBuffer() };
    await ask('readwrite', (store) => store.put(row));
  } catch {
    // It waits in memory only.
  }
}

/** What was left waiting, oldest first. */
export async function stashedPhotos(): Promise<StashedPhoto[]> {
  const rows = (await ask<Row[]>('readonly', (store) => store.getAll() as IDBRequest<Row[]>)) ?? [];
  return rows
    .filter((row) => row.full instanceof ArrayBuffer && row.thumb instanceof ArrayBuffer)
    .map((row) => ({ ...row, full: jpeg(row.full), thumb: jpeg(row.thumb) }))
    .sort((a, b) => a.addedAt - b.addedAt);
}

export async function unstashPhoto(id: string): Promise<void> {
  await ask('readwrite', (store) => store.delete(id));
}

export async function clearStash(): Promise<void> {
  await ask('readwrite', (store) => store.clear());
}
