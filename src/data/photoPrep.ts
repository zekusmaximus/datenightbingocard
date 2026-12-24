// Gets a photo ready to store: a copy no longer than 1600px on its long side and a
// 360px thumbnail for the card, both JPEG. Done on a canvas in the page, so nothing is
// sent anywhere until the upload itself.
import { DataError } from './errors';

export interface PreparedPhoto {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
}

const FULL_EDGE = 1600;
const THUMB_EDGE = 360;

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new DataError('photo-refused', "That photo couldn’t be read. Try another one, or a JPEG or PNG copy of it."));
    };
    img.src = url;
  });
}

function fit(width: number, height: number, edge: number): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function draw(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new DataError('photo-refused', "This browser couldn’t prepare the photo.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // JPEG has no transparency: put see-through PNGs on white rather than black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new DataError('photo-refused', "This browser couldn’t prepare the photo."))),
      'image/jpeg',
      quality,
    );
  });
}

export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new DataError('photo-refused', 'That file is not a photo.');
  }
  const img = await loadImage(file);
  const natural = { width: img.naturalWidth, height: img.naturalHeight };
  if (!natural.width || !natural.height) {
    throw new DataError('photo-refused', "That photo couldn’t be read. Try another one.");
  }

  const fullSize = fit(natural.width, natural.height, FULL_EDGE);
  // Halve in steps before the final resize: a single big downscale looks jagged.
  let source: CanvasImageSource = img;
  let w = natural.width;
  let h = natural.height;
  while (w / 2 >= fullSize.width * 1.5 && h / 2 >= fullSize.height * 1.5) {
    w = Math.round(w / 2);
    h = Math.round(h / 2);
    source = draw(source, w, h);
  }
  const fullCanvas = draw(source, fullSize.width, fullSize.height);
  const thumbSize = fit(fullSize.width, fullSize.height, THUMB_EDGE);
  const thumbCanvas = draw(fullCanvas, thumbSize.width, thumbSize.height);

  const [full, thumb] = await Promise.all([toJpeg(fullCanvas, 0.82), toJpeg(thumbCanvas, 0.72)]);
  return { full, thumb, width: fullSize.width, height: fullSize.height };
}
