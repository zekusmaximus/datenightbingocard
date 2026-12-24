// The photos of one date, as snapshots: a row of white-bordered prints lying a little
// askew, and a dashed space the size of a print where the next one goes.
//
// A chosen photo is there at once, from the phone's own copy, pale, and comes to full
// strength when it has been stored: like an instant photo developing. Without a signal it
// stays pale, and goes to the card by itself later (see src/lib/photoQueue.ts).
import { useEffect, useRef, useState } from 'react';
import { Glyph } from '@/components/Glyph';
import { DataError } from '@/data/errors';
import { MAX_PHOTOS_PER_SQUARE, isSealedFor } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { skinFor } from '@/lib/skin';
import { useBoard, useCard, useMyPersona, useSquare, useSquarePhotos, usePhotoUrl, useWaitingPhotos } from '@/stores/card';
import type { Photo } from '@/types';
import { leftOutNotice, photoAlt, savingStatus, snapshotLabel, takePhotos, waitingNotice } from './PhotoPicks';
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

/** A photo that was chosen a moment ago and is still being made ready for the card. */
interface Pick {
  id: string;
  url: string;
  file: File;
}

const FIELD_ID = 'photo-field';

/**
 * Asks the phone for photos. The field for it is made for this one question and stands on
 * the page itself. In the sheet it would go away with it while somebody is still in the
 * camera (the card is given at that moment, their idea has to move), and the picture they
 * just took with it.
 */
function askForPhotos(several: boolean, onChosen: (files: File[]) => void): void {
  // Not every iPhone says so when nothing was chosen. Then the last one is still here.
  document.getElementById(FIELD_ID)?.remove();
  const field = document.createElement('input');
  field.id = FIELD_ID;
  field.type = 'file';
  // No `capture`: the phone then offers both the camera and the library.
  field.accept = 'image/*';
  field.multiple = several;
  field.className = 'visually-hidden';
  field.tabIndex = -1;
  field.setAttribute('aria-hidden', 'true');
  field.addEventListener('change', () => {
    const files = Array.from(field.files ?? []);
    field.remove();
    onChosen(files);
  });
  field.addEventListener('cancel', () => field.remove());
  document.body.appendChild(field);
  field.click();
}

export function PhotoStrip({ squareId, canAdd = true, canRemove = true }: PhotoStripProps) {
  // A fresh strip for each square, so a photo on its way never shows under another date.
  return <Strip key={squareId} squareId={squareId} canAdd={canAdd} canRemove={canRemove} />;
}

function Strip({ squareId, canAdd, canRemove }: Required<PhotoStripProps>) {
  const square = useSquare(squareId);
  const board = useBoard(square?.board_id);
  const persona = useMyPersona(square?.board_id);
  const photos = useSquarePhotos(squareId);
  const waiting = useWaitingPhotos(squareId);
  const copies = useCard((s) => s.photoCopies);
  const [picks, setPicks] = useState<Pick[]>([]);
  // A photo keeps its id all the way to the card, so it is never shown twice.
  const known = new Set([...photos, ...waiting].map((p) => p.id));
  const preparing = picks.filter((pick) => !known.has(pick.id));
  const [viewing, setViewing] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  /** One photo at a time is made ready, in the order chosen: gentler on a phone's memory. */
  const line = useRef<Promise<void>>(Promise.resolve());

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
  const room = MAX_PHOTOS_PER_SQUARE - photos.length - waiting.length - preparing.length;
  const roomNow = useRef(room);
  roomNow.current = room;
  const removable = canRemove && !board?.archived_at;

  /** Hands the chosen photos to the store, which keeps them on this phone until they are on the card. */
  const add = async (chosen: Pick[], since: number) => {
    const said = new Set<string>();
    for (const { id, url, file } of chosen) {
      try {
        await useCard.getState().addPhoto(squareId, file, id, since);
      } catch (error) {
        // Three photos can be turned down for one reason: say it once.
        const words = error instanceof DataError ? error.message : '';
        if (!said.has(words)) notify.error(error, "That photo couldn’t be added. Try another one.");
        said.add(words);
      }
      setPicks((list) => list.filter((pick) => pick.id !== id));
      URL.revokeObjectURL(url);
    }
  };

  const onPick = (chosen: File[], since: number) => {
    if (chosen.length === 0) return;
    const { taken, leftOut } = takePhotos(chosen, roomNow.current);
    if (leftOut > 0) {
      const notice = leftOutNotice(taken.length, MAX_PHOTOS_PER_SQUARE);
      notify.info(notice.message, notice.description);
    }
    if (taken.length === 0) return;
    const next = taken.map((file) => ({ id: crypto.randomUUID(), url: URL.createObjectURL(file), file }));
    setPicks((list) => [...list, ...next]);
    line.current = line.current.then(() => add(next, since));
  };

  const ask = () => {
    // The date the photos are for is the one on screen now. If it has to move to another
    // square while they are being chosen, they go there with it.
    const since = performance.now();
    askForPhotos(room > 1, (files) => onPick(files, since));
  };

  if (known.size === 0 && preparing.length === 0 && !canAdd) return null;

  const stuck = waiting.filter((p) => p.state === 'waiting').length;
  // One list, so that a print keeps its place, its lean and its picture from the moment it
  // is chosen until it is on the card.
  const prints: ShownPrint[] = [
    ...photos.map((photo, i) => ({
      id: photo.id,
      photo,
      copy: copies[photo.id],
      width: photo.width,
      height: photo.height,
      label: snapshotLabel(alt, i, photos.length),
    })),
    ...waiting.map(({ id, url, width, height, state }) => ({
      id,
      copy: url,
      width,
      height,
      pending: state,
      label: state === 'sending' ? 'Saving the photo' : 'A photo that is still to be sent',
    })),
    ...preparing.map(({ id, url }) => ({ id, copy: url, pending: 'sending' as const, label: 'Saving the photo' })),
  ];

  return (
    <div ref={strip}>
      <ul className="flex flex-wrap items-start gap-x-[10px] gap-y-3" aria-label="Photos">
        {prints.map((print) => (
          <li key={print.id} className="flex-none" style={{ width: SNAPSHOT_WIDTH }}>
            <Print print={print} alt={alt} onOpen={print.photo ? () => view(print.id) : undefined} />
          </li>
        ))}
        {canAdd && room > 0 && (
          <li className="flex-none" style={{ width: SNAPSHOT_WIDTH }}>
            <button
              type="button"
              onClick={ask}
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
      {stuck > 0 && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="t-caption min-w-0">{waitingNotice(stuck)}</p>
          <button type="button" className="btn btn-outline btn-small flex-none" onClick={() => void useCard.getState().flushOutbox()}>
            Try now
          </button>
        </div>
      )}
      <p className="visually-hidden" role="status">
        {savingStatus(preparing.length + waiting.length - stuck)}
      </p>
      <PhotoViewer
        photos={photos}
        viewing={viewing}
        onViewingChange={setViewing}
        title={title}
        alt={alt}
        canRemove={removable}
        copies={copies}
        skin={board ? skinFor(board) : 'hall'}
      />
    </div>
  );
}

interface ShownPrint {
  id: string;
  /** The record on the card. Missing while the photo is still on its way there. */
  photo?: Photo;
  /** The phone's own copy of the picture, for a photo that was added from here. */
  copy?: string;
  width?: number | null;
  height?: number | null;
  pending?: 'sending' | 'waiting';
  label: string;
}

/** One print, before and after its photo is stored: the same element all the way through. */
function Print({ print, alt, onOpen }: { print: ShownPrint; alt: string; onOpen?: () => void }) {
  const { id, photo, copy, ...rest } = print;
  const stored = usePhotoUrl(photo ? (photo.thumb_path ?? photo.storage_path) : null);
  return <Snapshot seed={id} src={copy ?? stored} alt={alt} onOpen={onOpen} {...rest} />;
}
