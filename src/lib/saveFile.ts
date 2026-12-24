// Giving the person a file.
//
// On a computer or an Android phone a download link does it. On an iPhone it does not:
// an app on the Home Screen has no downloads at all (the link opens the file as a page
// with no way back), and Safari asks about every file, so of a handful only one
// survives. There the share sheet is the way to save ("Save to Files", "Save Images"),
// and it takes several files at once. It only opens straight from a tap, though: when
// making the files took a while, that tap is used up.
//
// A calendar file can be mailed or sent from the share sheet, to either of them, and be
// added from the mail. The sheet itself offers no calendar to put it in.
import { isIos } from './device';

export type SaveResult =
  /** Handed to the browser's downloads or through the share sheet. */
  | 'saved'
  /** The person closed the share sheet without choosing. */
  | 'cancelled'
  /** The phone wants a fresh tap: keep the files, offer a button, and call this again from it. */
  | 'tap-again';

/** The parts of the browser this needs, so the choices can be tested without one. */
export interface SaveMeans {
  ios: boolean;
  canShare: (files: File[]) => boolean;
  share: (files: File[]) => Promise<void>;
  download: (file: File) => void;
  pause: (ms: number) => Promise<void>;
}

/** Browsers drop downloads that arrive in a burst, so each file gets a moment. */
const BETWEEN_FILES_MS = 400;
/** Long enough for a slow phone to have started reading the file. */
const KEEP_LINK_MS = 60_000;

function downloadLink(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), KEEP_LINK_MS);
}

export function browserMeans(): SaveMeans {
  return {
    ios: isIos(),
    canShare: (files) => typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files }),
    share: (files) => navigator.share({ files }),
    download: downloadLink,
    pause: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
  };
}

/**
 * Saves files that are already made. Call it straight from a tap where possible: nothing
 * here waits before the share sheet is asked for.
 */
export async function saveFiles(files: File[], means: SaveMeans = browserMeans()): Promise<SaveResult> {
  if (files.length === 0) return 'saved';
  if (means.ios && means.canShare(files)) {
    try {
      await means.share(files);
      return 'saved';
    } catch (error) {
      const name = error instanceof Error || error instanceof DOMException ? error.name : '';
      // Closed without choosing, or still open from the press a moment ago.
      if (name === 'AbortError' || name === 'InvalidStateError') return 'cancelled';
      if (name === 'NotAllowedError') return 'tap-again';
      // The share sheet is broken here for some other reason: try the ordinary way.
    }
  }
  for (let i = 0; i < files.length; i += 1) {
    if (i > 0) await means.pause(BETWEEN_FILES_MS);
    means.download(files[i]);
  }
  return 'saved';
}
