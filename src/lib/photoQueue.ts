// Photos on their way to the card.
//
// A photo is shown the moment it is chosen and goes up behind that, one at a time. When
// there is no way through it waits and goes by itself later, with a growing pause between
// tries; only a photo the server will never take is given up. The bytes are kept on the
// phone meanwhile (src/data/photoStash.ts), so closing the app costs nobody a picture.
import type { StashedPhoto } from '@/data/photoStash';

export interface WaitingPhoto {
  id: string;
  boardId: string;
  squareId: string;
  /** The phone's own copy of the picture. */
  url: string;
  width: number;
  height: number;
  bytes: number;
  /** "waiting": a try did not get through, or it is not its turn to go yet. */
  state: 'sending' | 'waiting';
}

export interface PhotoQueueOptions<Stored> {
  upload: (photo: StashedPhoto) => Promise<Stored>;
  /** The photo is stored. `url` is the phone's own copy, still good. */
  onStored: (stored: Stored, photo: WaitingPhoto) => void;
  /** The server will never take this one. */
  onRefused: (error: unknown, photo: WaitingPhoto) => void;
  onChange: (list: WaitingPhoto[]) => void;
  isRefusal: (error: unknown) => boolean;
  /** Whether a photo's square is ready for it: an idea that is not on the card yet has no place for photos. */
  mayGo: (photo: StashedPhoto) => boolean;
  stash: (photo: StashedPhoto) => Promise<void>;
  unstash: (id: string) => Promise<void>;
  makeUrl: (blob: Blob) => string;
}

interface Item {
  photo: StashedPhoto;
  url: string;
  state: WaitingPhoto['state'];
  /** Settles once the phone has written the photo down, so that crossing it off always comes after. */
  stashed: Promise<void>;
}

export const FIRST_PAUSE_MS = 20_000;
export const LONGEST_PAUSE_MS = 5 * 60_000;

export class PhotoQueue<Stored> {
  private items: Item[] = [];
  private round: Promise<void> | null = null;
  private pause = FIRST_PAUSE_MS;
  private notBefore = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: PhotoQueueOptions<Stored>) {}

  list(): WaitingPhoto[] {
    return this.items.map((item) => this.shown(item));
  }

  /** Takes a photo in and sends it. Resolves once it is safe on the phone. */
  add(photo: StashedPhoto): Promise<void> {
    const stashed = this.options.stash(photo);
    this.items.push({ photo, url: this.options.makeUrl(photo.full), state: 'sending', stashed });
    this.say();
    void this.send(true);
    return stashed;
  }

  /**
   * Photos left waiting from the last time the app ran. `squareNow` says where the idea of a
   * square is by this time, if it has moved before its photos were read back.
   */
  restore(photos: readonly StashedPhoto[], squareNow: (squareId: string) => string = (id) => id): void {
    const known = new Set(this.items.map((item) => item.photo.id));
    const left = photos.filter((photo) => !known.has(photo.id));
    if (left.length === 0) return;
    const back = left.map((was): Item => {
      const squareId = squareNow(was.squareId);
      const photo = squareId === was.squareId ? was : { ...was, squareId };
      return { photo, url: this.options.makeUrl(photo.full), state: 'waiting', stashed: photo === was ? Promise.resolve() : this.options.stash(photo) };
    });
    this.items = [...back, ...this.items];
    this.say();
  }

  /**
   * Sends what is waiting. After a failure it keeps to the pause, unless `now`: somebody
   * asked for it, or the connection has just come back.
   */
  send(now = false): Promise<void> {
    if (now) {
      this.pause = FIRST_PAUSE_MS;
      this.notBefore = 0;
    }
    if (this.round) return this.round;
    if (this.items.length === 0 || Date.now() < this.notBefore) return Promise.resolve();
    this.round = this.sendAll().finally(() => {
      this.round = null;
    });
    return this.round;
  }

  /** The idea they belong to went to another square: so do its photos. */
  move(fromSquareId: string, toSquareId: string): void {
    const moving = this.items.filter((item) => item.photo.squareId === fromSquareId);
    if (moving.length === 0) return;
    for (const item of moving) {
      const photo = { ...item.photo, squareId: toSquareId };
      item.photo = photo;
      item.stashed = item.stashed.then(() => this.options.stash(photo));
    }
    this.say();
  }

  /** Lets go of the photos this is true for. They are returned as they were shown. */
  drop(which: (photo: StashedPhoto) => boolean): WaitingPhoto[] {
    const gone = this.items.filter((item) => which(item.photo));
    if (gone.length === 0) return [];
    this.items = this.items.filter((item) => !gone.includes(item));
    for (const item of gone) this.crossOff(item);
    this.say();
    return gone.map((item) => this.shown(item));
  }

  private crossOff(item: Item): void {
    void item.stashed.then(() => this.options.unstash(item.photo.id));
  }

  private shown({ photo, url, state }: Item): WaitingPhoto {
    const { id, boardId, squareId, width, height } = photo;
    return { id, boardId, squareId, url, width, height, bytes: photo.full.size + photo.thumb.size, state };
  }

  private say(): void {
    this.options.onChange(this.list());
  }

  private mark(items: readonly Item[], state: WaitingPhoto['state']): void {
    const changing = items.filter((item) => item.state !== state);
    if (changing.length === 0) return;
    for (const item of changing) item.state = state;
    this.say();
  }

  private async sendAll(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (;;) {
      const item = this.items.find((candidate) => this.options.mayGo(candidate.photo));
      if (!item) break;
      const sent = item.photo;
      this.mark([item], 'sending');
      try {
        const stored = await this.options.upload(sent);
        this.pause = FIRST_PAUSE_MS;
        // Let go of in the meantime (the phone was taken off the card, or a refresh
        // brought the stored photo first).
        if (!this.items.includes(item)) continue;
        this.items = this.items.filter((other) => other !== item);
        this.crossOff(item);
        this.options.onStored(stored, this.shown(item));
        this.say();
      } catch (error) {
        if (!this.items.includes(item)) continue;
        if (this.options.isRefusal(error)) {
          this.items = this.items.filter((other) => other !== item);
          this.crossOff(item);
          this.options.onRefused(error, this.shown(item));
          this.say();
          continue;
        }
        // No way through just now, and the others would fare the same.
        this.notBefore = Date.now() + this.pause;
        this.timer = setTimeout(() => void this.send(), this.pause);
        this.pause = Math.min(this.pause * 2, LONGEST_PAUSE_MS);
        break;
      }
    }
    this.mark(this.items, 'waiting');
  }
}
