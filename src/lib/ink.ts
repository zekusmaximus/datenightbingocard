// Geometry for dauber ink: blots, their specks, and the streak drawn through a line.
// Everything is seeded, so a square's blot has its own shape and keeps it on every
// phone and every visit.

export type Rng = () => number;

/** Small, fast, well-mixed PRNG (mulberry32). */
export function seededRandom(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit seed from a string such as a square id (FNV-1a). */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const f = (n: number) => (Math.round(n * 100) / 100).toString();

export interface BlotOptions {
  /** Points on the outline. More points, lumpier edge. */
  points?: number;
  /** Radius variation as a fraction of the radius (0.065 = 6.5%). */
  jitter?: number;
}

/** A closed, slightly irregular blob: a ring of jittered points joined by a smooth spline. */
export function blotPath(seed: number, cx: number, cy: number, radius: number, options: BlotOptions = {}): string {
  const { points = 14, jitter = 0.065 } = options;
  const rand = seededRandom(seed);
  const turn = rand() * Math.PI * 2;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < points; i++) {
    const angle = turn + (i / points) * Math.PI * 2;
    const r = radius * (1 + (rand() - 0.5) * 2 * jitter);
    pts.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
  }
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < points; i++) {
    const p0 = pts[(i - 1 + points) % points];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % points];
    const p3 = pts[(i + 2) % points];
    // Catmull-Rom to cubic Bezier.
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${f(c1x)},${f(c1y)} ${f(c2x)},${f(c2y)} ${f(p2[0])},${f(p2[1])}`;
  }
  return `${d}Z`;
}

export interface Speck {
  x: number;
  y: number;
  r: number;
}

/** Two or three flecks of ink thrown just outside the blot. */
export function blotSpecks(seed: number, cx: number, cy: number, radius: number): Speck[] {
  const rand = seededRandom(seed ^ 0x9e3779b9);
  const count = 2 + Math.floor(rand() * 2);
  const specks: Speck[] = [];
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const distance = radius * (1.06 + rand() * 0.14);
    specks.push({
      x: cx + Math.cos(angle) * distance,
      y: cy + Math.sin(angle) * distance,
      r: radius * (0.03 + rand() * 0.04),
    });
  }
  return specks;
}

/** Where the blot sits inside its square: a few percent off center, like a real hand. */
export function blotOffset(seed: number, amount = 3): { dx: number; dy: number } {
  const rand = seededRandom(seed ^ 0x51ed270b);
  return { dx: (rand() - 0.5) * 2 * amount, dy: (rand() - 0.5) * 2 * amount };
}

/**
 * The streak a dauber leaves when it is dragged through a winning line: a ribbon with a
 * slightly uneven edge that passes through each point in turn.
 */
export function streakPath(points: ReadonlyArray<readonly [number, number]>, width: number, seed: number): string {
  if (points.length < 2) return '';
  const rand = seededRandom(seed);
  const first = points[0];
  const last = points[points.length - 1];
  const dx = last[0] - first[0];
  const dy = last[1] - first[1];
  const length = Math.hypot(dx, dy) || 1;
  // Unit vectors along and across the line.
  const ux = dx / length;
  const uy = dy / length;
  const nx = -uy;
  const ny = ux;

  const steps = (points.length - 1) * 2;
  const top: Array<[number, number]> = [];
  const bottom: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = first[0] + dx * t;
    const py = first[1] + dy * t;
    const drift = (rand() - 0.5) * width * 0.22;
    const half = (width / 2) * (0.88 + rand() * 0.24);
    top.push([px + nx * (drift - half), py + ny * (drift - half)]);
    bottom.push([px + nx * (drift + half), py + ny * (drift + half)]);
  }

  const smooth = (pts: Array<[number, number]>) => {
    let d = '';
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const mx = (prev[0] + cur[0]) / 2;
      const my = (prev[1] + cur[1]) / 2;
      d += i === 1 ? `L${f(mx)},${f(my)}` : `Q${f(prev[0])},${f(prev[1])} ${f(mx)},${f(my)}`;
    }
    const end = pts[pts.length - 1];
    return `${d}L${f(end[0])},${f(end[1])}`;
  };

  // Rounded ends: bulge half a width beyond the first and last points.
  const capStart: [number, number] = [first[0] - ux * width * 0.45, first[1] - uy * width * 0.45];
  const capEnd: [number, number] = [last[0] + ux * width * 0.45, last[1] + uy * width * 0.45];
  const reversedBottom = [...bottom].reverse();

  return (
    `M${f(top[0][0])},${f(top[0][1])}` +
    smooth(top) +
    `Q${f(capEnd[0])},${f(capEnd[1])} ${f(reversedBottom[0][0])},${f(reversedBottom[0][1])}` +
    smooth(reversedBottom) +
    `Q${f(capStart[0])},${f(capStart[1])} ${f(top[0][0])},${f(top[0][1])}Z`
  );
}
