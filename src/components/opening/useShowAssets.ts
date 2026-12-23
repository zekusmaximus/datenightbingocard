// What the show needs in hand before "Open it" can be pressed: its type, and last
// year's photos. It never waits longer than four seconds: a slow photo arrives late
// into its frame rather than holding up the evening.
import { useEffect, useRef, useState } from 'react';

const MAX_WAIT_MS = 4000;

// Every face a caption, a title or a numeral is set in. Asking for them by name
// fetches the ones no text on screen has used yet.
const FACES = [
  '700 48px "Cormorant Garamond"',
  '600 28px "Cormorant Garamond"',
  'italic 500 24px "Cormorant Garamond"',
  '600 10px "Nunito"',
  '900 96px "Big Shoulders"',
  '800 36px "Big Shoulders"',
  'italic 500 24px "Besley"',
  '400 22px "Besley"',
];

export interface ShowAssets {
  /** The type has arrived, or waiting was given up: text can be set without it changing shape. */
  typeReady: boolean;
  /** Type and photos are in hand, or four seconds have passed. */
  ready: boolean;
  /** Width over height of each photo that has arrived, by storage path. */
  ratios: Record<string, number>;
}

/**
 * @param paths storage paths of the photos the scenes will show
 * @param urls  signed links by storage path (they can arrive after the paths do)
 */
export function useShowAssets(paths: readonly string[], urls: Record<string, string>): ShowAssets {
  const [fonts, setFonts] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set());
  const [ratios, setRatios] = useState<Record<string, number>>({});
  // Held on to so the browser keeps the decoded pictures until the scenes ask for them.
  const images = useRef(new Map<string, HTMLImageElement>());

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => live && setTimedOut(true), MAX_WAIT_MS);
    const done = () => live && setFonts(true);
    if (!document.fonts) done();
    else {
      Promise.all(FACES.map((face) => document.fonts.load(face)))
        .then(() => document.fonts.ready)
        .then(done, done);
    }
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  const wanted = paths.join('\n');
  useEffect(() => {
    for (const path of wanted ? wanted.split('\n') : []) {
      const url = urls[path];
      if (!url || images.current.has(path)) continue;
      const image = new Image();
      // The same request the scene's <img> makes, so the picture is fetched once.
      image.crossOrigin = 'anonymous';
      image.decoding = 'async';
      const settle = () => setSettled((prev) => new Set(prev).add(path));
      image.onload = () => {
        if (image.naturalWidth > 0 && image.naturalHeight > 0) {
          setRatios((prev) => ({ ...prev, [path]: image.naturalWidth / image.naturalHeight }));
        }
        settle();
      };
      image.onerror = settle;
      images.current.set(path, image);
      image.src = url;
    }
  }, [wanted, urls]);

  const photosIn = wanted === '' || wanted.split('\n').every((path) => settled.has(path));
  return { typeReady: fonts || timedOut, ready: timedOut || (fonts && photosIn), ratios };
}
