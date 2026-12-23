// The photos of one date, as snapshots: a row of white-bordered prints lying a little
// askew, and a dashed space the size of a print where the next one goes.
//
// A chosen photo goes up at once from the phone's own copy, pale, and comes to full
// strength when it has been stored: like an instant photo developing.
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Glyph } from '@/components/Glyph';
import { DataError } from '@/data/errors';
import { MAX_PHOTOS_PER_SQUARE, isSealedFor } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { skinFor } from '@/lib/skin';
import { useBoard, useCard, useMyPersona, useSquare, useSquarePhotos, usePhotoUrl } from '@/stores/card';
import type { Photo } from '@/types';
import { leftOutNotice, photoAlt, savingStatus, settledPhotos, snapshotLabel, takePhotos } from './PhotoPicks';
import { PhotoViewer } from './PhotoViewer';
import { Snapshot } from './Snapshot';
import { DEFAULT_ASPECT } from './SnapshotShape';

export interface PhotoStripProps {
  squareId: string;
  /** Show "Add a photo". */
  canAdd?: boolean;
  /** Allow removing photos (never on a kept card). */
  canRemove?: boolean;
}

/** Three prints to a row: about 110px each on a 390px phone, 87px on a 320px one. */
const SNAPSHOT_WIDTH = 'clamp(84px, calc((100% - 20px) / 3), 112px)';

/** A photo that was just chosen: shown from the phone's own copy while it is stored. */
interface Preview {
  key: string;
  url: string;
}

let previewCount = 0;

export function PhotoStrip({ squareId, canAdd = true, canRemove = true }: PhotoStripProps) {
  // A fresh strip for each square, so a photo on its way never shows under another date.
  return <Strip key={squareId} squareId={squareId} canAdd={canAdd} canRemove={canRemove} />;
}

function Strip({ squareId, canAdd, canRemove }: Required<PhotoStripProps>) {
  const square = useSquare(squareId);
  const board = useBoard(square?.board_id);
  const persona = useMyPersona(square?.board_id);
  const stored = useSquarePhotos(squareId);
  const [previews, setPreviews] = useState<Preview[]>([]);
  // Stored photos that started here keep their preview's place, lean and picture, so
  // nothing jumps at the moment the upload lands.
  const [adopted, setAdopted] = useState<Record<string, Preview>>({});
  // While an upload is in flight: the ids of the photos that were here when it began.
  const [before, setBefore] = useState<string[] | null>(null);
  const photos = settledPhotos(stored, before, adopted);
  const [viewing, setViewing] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const waiting = useRef<Array<Preview & { file: File }>>([]);
  const sending = useRef(false);
  const mounted = useRef(true);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    mounted.current = true;
    const made = urls.current;
    return () => {
      mounted.current = false;
      for (const url of made) URL.revokeObjectURL(url);
      made.clear();
    };
  }, []);

  // When the large view shuts, a keyboard goes back to the print that opened it (or, if
  // that photo was removed there, to whatever now comes first in the strip).
  useEffect(() => {
    if (viewing !== null || !opener.current) return;
    const print = opener.current;
    opener.current = null;
    const back = print.isConnected ? print : strip.current?.querySelector<HTMLElement>('button:not(:disabled)');
    back?.focus({ preventScroll: true });
  }, [viewing]);

  const view = (id: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setViewing(id);
  };

  // A sealed square's title is not this phone's to read out.
  const title = square && !isSealedFor(square, persona) ? (square.title ?? '').trim() : '';
  const alt = photoAlt(title);
  const room = MAX_PHOTOS_PER_SQUARE - photos.length - previews.length;
  const removable = canRemove && !board?.archived_at;

  /** One at a time, in the order chosen: gentler on a phone's memory, and the order holds. */
  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    const said = new Set<string>();
    try {
      for (let next = waiting.current.shift(); next; next = waiting.current.shift()) {
        const { key, url, file } = next;
        if (mounted.current) {
          setBefore(
            useCard
              .getState()
              .photos.filter((p) => p.square_id === squareId)
              .map((p) => p.id),
          );
        }
        try {
          const photo = await useCard.getState().addPhoto(squareId, file);
          if (mounted.current) {
            // The preview becomes the stored photo in place: same print, same lean.
            setAdopted((a) => ({ ...a, [photo.id]: { key, url } }));
            setPreviews((list) => list.filter((p) => p.key !== key));
          }
        } catch (error) {
          if (mounted.current) setPreviews((list) => list.filter((p) => p.key !== key));
          URL.revokeObjectURL(url);
          urls.current.delete(url);
          // Three photos chosen with no signal fail three times for one reason: say it once.
          const words = error instanceof DataError ? error.message : '';
          if (!said.has(words)) {
            said.add(words);
            notify.error(error, "The photo didn't upload. Try again.");
          }
        }
      }
    } finally {
      sending.current = false;
      if (mounted.current) setBefore(null);
    }
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(event.target.files ?? []);
    // Clear it, so choosing the same photo again still counts as a change.
    event.target.value = '';
    if (chosen.length === 0) return;
    const { taken, leftOut } = takePhotos(chosen, room);
    if (leftOut > 0) {
      const notice = leftOutNotice(taken.length, MAX_PHOTOS_PER_SQUARE);
      notify.info(notice.message, notice.description);
    }
    if (taken.length === 0) return;
    const fresh = taken.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      previewCount += 1;
      return { key: `preview-${previewCount}-${file.size}-${file.lastModified}`, url, file };
    });
    setPreviews((list) => [...list, ...fresh.map(({ key, url }) => ({ key, url }))]);
    waiting.current.push(...fresh);
    void send();
  };

  if (photos.length === 0 && previews.length === 0 && !canAdd) return null;

  // One list, so a preview that becomes a stored photo keeps its place in it.
  const prints = [
    ...photos.map((photo, i) => ({
      key: adopted[photo.id]?.key ?? photo.id,
      photo,
      local: adopted[photo.id]?.url,
      label: snapshotLabel(alt, i, photos.length),
    })),
    ...previews.map((preview) => ({ key: preview.key, photo: null, local: preview.url, label: 'Saving the photo' })),
  ];
  const locals: Record<string, string> = {};
  for (const print of prints) {
    if (print.photo && print.local) locals[print.photo.id] = print.local;
  }

  return (
    <div ref={strip}>
      <ul className="flex flex-wrap items-start gap-x-[10px] gap-y-3" aria-label="Photos">
        {prints.map(({ key, photo, local, label }) => (
          <li key={key} className="flex-none" style={{ width: SNAPSHOT_WIDTH }}>
            <Print photo={photo} seed={key} local={local} alt={alt} label={label} onOpen={photo ? () => view(photo.id) : undefined} />
          </li>
        ))}
        {canAdd && room > 0 && (
          <li className="flex-none" style={{ width: SNAPSHOT_WIDTH }}>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="relative block w-full rotate-[1.6deg] rounded-lg border-2 border-dashed border-primary p-1 pb-4 text-primary transition-transform duration-press ease-press active:scale-[0.97]"
            >
              {/* Sized exactly like a print: the same borders around the same picture shape. */}
              <span aria-hidden="true" className="block" style={{ aspectRatio: String(DEFAULT_ASPECT) }} />
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-1">
                <Glyph name="camera" size={22} />
                <span className="font-display text-[1.0625rem] font-bold leading-[1.1]">Add a photo</span>
              </span>
            </button>
          </li>
        )}
      </ul>
      {canAdd && (
        // No `capture`: the phone then offers both the camera and the library.
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple={room > 1}
          onChange={onPick}
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
        />
      )}
      <p className="visually-hidden" role="status">
        {savingStatus(previews.length)}
      </p>
      <PhotoViewer
        photos={photos}
        viewing={viewing}
        onViewingChange={setViewing}
        title={title}
        alt={alt}
        canRemove={removable}
        locals={locals}
        skin={board ? skinFor(board) : 'hall'}
      />
    </div>
  );
}

interface PrintProps {
  /** Null while the photo is still on its way to the card. */
  photo: Photo | null;
  seed: string;
  /** The phone's own copy of the picture, for a photo that was added here a moment ago. */
  local: string | undefined;
  alt: string;
  label: string;
  onOpen?: () => void;
}

/** One print, before and after its photo is stored: the same element all the way through. */
function Print({ photo, seed, local, alt, label, onOpen }: PrintProps) {
  const stored = usePhotoUrl(photo ? (photo.thumb_path ?? photo.storage_path) : null);
  return (
    <Snapshot
      seed={seed}
      src={local ?? stored}
      alt={alt}
      width={photo?.width}
      height={photo?.height}
      saving={!photo}
      label={label}
      onOpen={onOpen}
    />
  );
}
