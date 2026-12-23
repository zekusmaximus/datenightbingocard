// The arithmetic behind the ink effects: what a fleck or a falling blot is, how it
// moves from one frame to the next, and how each effect throws its particles. Nothing
// here touches a canvas, so it can all be checked in a unit test.
import type { Rng } from '@/lib/ink';

export const INK = '#FF3D9A';
export const WHITE = '#FFFFFF';

/** Above this many live particles, new ones are turned away. */
export const MAX_PARTICLES = 400;

export interface Point {
  x: number;
  y: number;
}

export interface Particle {
  /** A fleck is a drop of thrown ink; a blot is a whole dauber mark, falling. */
  kind: 'fleck' | 'blot';
  x: number;
  y: number;
  /** Pixels a second. */
  vx: number;
  vy: number;
  r: number;
  /** A fleck is never quite round: its short axis as a fraction of its long one. */
  squash: number;
  rot: number;
  /** Radians a second. */
  spin: number;
  /** How fast it loses speed: velocity falls by e^-drag every second. */
  drag: number;
  /** Pixels a second, every second. */
  gravity: number;
  /** Seconds. Negative while it waits its turn. */
  age: number;
  life: number;
  /** The fraction of its life after which it starts to fade. 1 means it never does. */
  fadeFrom: number;
  color: string;
  /** Which of the blot shapes to draw. */
  shape: number;
  /** Once its top edge is below this, it has left the screen. */
  floor: number;
}

/** Moves a particle on by `dt` seconds. Returns false once it is finished. */
export function step(p: Particle, dt: number): boolean {
  p.age += dt;
  if (p.age < 0) return true;
  const keep = Math.exp(-p.drag * dt);
  p.vx *= keep;
  p.vy = p.vy * keep + p.gravity * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.rot += p.spin * dt;
  return p.age < p.life && p.y - p.r < p.floor;
}

/** How solid a particle is right now, 0 to 1. */
export function alphaOf(p: Particle): number {
  if (p.age < 0) return 0;
  const t = p.age / p.life;
  if (t >= 1) return 0;
  if (p.fadeFrom >= 1 || t <= p.fadeFrom) return 1;
  return 1 - (t - p.fadeFrom) / (1 - p.fadeFrom);
}

/** As many of `incoming` as there is room for. */
export function admit(live: number, incoming: Particle[]): Particle[] {
  const room = Math.max(0, MAX_PARTICLES - live);
  return incoming.length <= room ? incoming : incoming.slice(0, room);
}

function fleck(rand: Rng, at: Point, color: string): Particle {
  return {
    kind: 'fleck',
    x: at.x,
    y: at.y,
    vx: 0,
    vy: 0,
    r: 2,
    squash: 0.66 + rand() * 0.34,
    rot: rand() * Math.PI,
    spin: 0,
    drag: 0,
    gravity: 0,
    age: 0,
    life: 0.6,
    fadeFrom: 0.55,
    color,
    shape: 0,
    floor: Infinity,
  };
}

export interface BurstOptions {
  count?: number;
  color?: string;
  power?: number;
}

/**
 * Flecks thrown outward from a point: fast at first, slowing hard, gone in about
 * 700ms. Mostly small, with the odd fat drop.
 */
export function burstFlecks(at: Point, { count = 14, color = INK, power = 1 }: BurstOptions, rand: Rng): Particle[] {
  const flecks: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const angle = ((i + rand()) / count) * Math.PI * 2;
    const speed = (150 + rand() * 390) * power;
    const start = rand() * 7;
    const p = fleck(rand, { x: at.x + Math.cos(angle) * start, y: at.y + Math.sin(angle) * start }, color);
    p.vx = Math.cos(angle) * speed;
    p.vy = Math.sin(angle) * speed;
    p.r = (1.5 + rand() * rand() * 4.6) * Math.sqrt(power);
    p.drag = 4.6 + rand() * 2;
    p.gravity = 260;
    p.life = 0.44 + rand() * 0.28;
    flecks.push(p);
  }
  return flecks;
}

/** For people who asked for less motion: the same flecks, already landed, fading where they lie. */
export function stillFlecks(at: Point, { count = 14, color = INK, power = 1 }: BurstOptions, rand: Rng): Particle[] {
  const flecks: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const angle = ((i + rand()) / count) * Math.PI * 2;
    const distance = (12 + rand() * 58) * power;
    const p = fleck(rand, { x: at.x + Math.cos(angle) * distance, y: at.y + Math.sin(angle) * distance }, color);
    p.r = (1.5 + rand() * rand() * 4.6) * Math.sqrt(power);
    p.life = 0.6;
    p.fadeFrom = 0.25;
    flecks.push(p);
  }
  return flecks;
}

export interface RainOptions {
  count?: number;
  durationMs?: number;
}

export const BLOT_SHAPES = 5;

/** Blots let go from above the screen over the first part of `durationMs`, turning a little as they fall. */
export function rainBlots({ count = 30, durationMs = 1500 }: RainOptions, width: number, height: number, rand: Rng): Particle[] {
  const blots: Particle[] = [];
  // Wide screens get bigger ink, or the blots look like confetti.
  const scale = Math.min(1.5, Math.max(1, width / 420));
  for (let i = 0; i < count; i++) {
    const r = (8 + rand() * rand() * 22) * scale;
    blots.push({
      kind: 'blot',
      // Spread evenly, then nudged: pure chance leaves holes and clumps.
      x: ((i + 0.15 + rand() * 0.7) / count) * width,
      y: -r - rand() * 50,
      vx: (rand() - 0.5) * 46,
      vy: 420 + rand() * 340,
      r,
      squash: 1,
      rot: rand() * Math.PI * 2,
      spin: (rand() - 0.5) * 2.6,
      drag: 0,
      gravity: 900,
      age: -rand() * (durationMs / 1000) * 0.42,
      life: 4,
      fadeFrom: 1,
      color: INK,
      shape: Math.floor(rand() * BLOT_SHAPES),
      floor: height,
    });
  }
  return blots;
}

/** One firework: a ring of flecks that opens, arcs over and falls, with a slower ring inside it. */
export function shellFlecks(at: Point, { count = 26, color = INK, power = 1 }: BurstOptions, rand: Rng): Particle[] {
  const flecks: Particle[] = [];
  const reach = (250 + rand() * 110) * power;
  const turn = rand() * Math.PI * 2;
  const ring = (n: number, speedFactor: number, size: number) => {
    for (let i = 0; i < n; i++) {
      const angle = turn + ((i + (rand() - 0.5) * 0.3) / n) * Math.PI * 2;
      const speed = reach * speedFactor * (0.93 + rand() * 0.14);
      const p = fleck(rand, at, color);
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.r = size * (0.8 + rand() * 0.9);
      p.drag = 2.3;
      p.gravity = 230;
      p.life = 1 + rand() * 0.5;
      p.fadeFrom = 0.5;
      flecks.push(p);
    }
  };
  ring(count, 1, 3.5);
  ring(Math.round(count / 3), 0.48, 2.4);
  return flecks;
}

export interface Shell {
  /** Milliseconds after the show starts. */
  atMs: number;
  x: number;
  y: number;
  color: string;
  count: number;
  power: number;
}

/**
 * When and where each firework goes off: in the upper two thirds, never evenly timed,
 * pink with the odd white one. Opens with two close together.
 */
export function fireworkPlan(durationMs: number, width: number, height: number, rand: Rng): Shell[] {
  const shells: Shell[] = [];
  // The last shell needs about a second to open and fall inside the time asked for.
  const lastStart = Math.max(0, durationMs - 1100);
  let atMs = 0;
  let side = rand() < 0.5 ? 0 : 1;
  while (atMs <= lastStart) {
    // Alternate halves of the screen so two in a row never land on each other.
    const x = side === 0 ? 0.1 + rand() * 0.38 : 0.52 + rand() * 0.38;
    side = 1 - side;
    shells.push({
      atMs,
      x: x * width,
      y: (0.09 + rand() * 0.5) * height,
      color: shells.length > 0 && rand() < 0.22 ? WHITE : INK,
      count: 20 + Math.floor(rand() * 9),
      power: (0.8 + rand() * 0.5) * Math.min(1.5, Math.max(0.85, width / 420)),
    });
    atMs += shells.length === 1 ? 140 : 200 + rand() * 300;
  }
  return shells;
}
