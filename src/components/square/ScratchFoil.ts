// Painting foil on a canvas, and rubbing it off again. The foil is the `.foil` class
// from index.css redrawn stroke for stroke (same gradient, same fine diagonal lines), so
// a scratch panel and a sealed square on the card are plainly the same stuff.
import type { Point } from './ScratchGrid';

/** The brush: about a fingertip across. */
export const BRUSH = 44;

const FOIL_ANGLE = 115;
const FOIL_STOPS: ReadonlyArray<readonly [number, string]> = [
  [0, '#8E96A6'],
  [0.24, '#DDE2EA'],
  [0.43, '#AAB2BF'],
  [0.58, '#F4F6FA'],
  [0.77, '#A1A9B8'],
  [1, '#CDD3DD'],
];
/** Night ink, as the three channels of an rgba(). */
const INK = '21, 18, 63';

export interface GradientLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Where a CSS `linear-gradient(<degrees>deg, ...)` starts and ends inside a box, so a
 * canvas gradient lands exactly where the stylesheet's would.
 */
export function cssGradientLine(degrees: number, width: number, height: number): GradientLine {
  const angle = (degrees * Math.PI) / 180;
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
  const cx = width / 2;
  const cy = height / 2;
  return { x0: cx - dx * half, y0: cy - dy * half, x1: cx + dx * half, y1: cy + dy * half };
}

/** Covers the whole panel in foil, with a few words pressed lightly into it. */
export function paintFoil(ctx: CanvasRenderingContext2D, width: number, height: number, words: string): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);

  const line = cssGradientLine(FOIL_ANGLE, width, height);
  const gradient = ctx.createLinearGradient(line.x0, line.y0, line.x1, line.y1);
  for (const [stop, colour] of FOIL_STOPS) gradient.addColorStop(stop, colour);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // The grain: 1px lines every 4px, running up to the right.
  ctx.strokeStyle = `rgba(${INK}, 0.06)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const step = 4 * Math.SQRT2;
  for (let c = step / 2; c < width + height; c += step) {
    ctx.moveTo(c, 0);
    ctx.lineTo(0, c);
  }
  ctx.stroke();

  // Embossed: a bright lower edge under a slightly darker face.
  const size = Math.max(22, Math.min(30, width * 0.1));
  ctx.font = `800 ${size}px "Big Shoulders", "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fillText(words, width / 2, height / 2 + 1.25);
  ctx.fillStyle = `rgba(${INK}, 0.42)`;
  ctx.fillText(words, width / 2, height / 2);
  ctx.restore();
}

/**
 * Rubs the foil off along a line with a round brush. Consecutive pointer positions are
 * joined this way, so a fast stroke leaves no gaps.
 */
export function rub(ctx: CanvasRenderingContext2D, from: Point, to: Point, brush = BRUSH): void {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = brush;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  // A press without a move is a dot, and not every browser draws a zero-length line.
  ctx.beginPath();
  ctx.arc(to.x, to.y, brush / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Rubs every stroke made so far back off a freshly painted foil. Strokes are kept as
 * fractions of the panel, so they land in the same place after it changes size.
 */
export function replayStrokes(ctx: CanvasRenderingContext2D, strokes: ReadonlyArray<ReadonlyArray<Point>>, width: number, height: number): void {
  for (const stroke of strokes) {
    let last: Point | null = null;
    for (const point of stroke) {
      const here = { x: point.x * width, y: point.y * height };
      rub(ctx, last ?? here, here);
      last = here;
    }
  }
}
