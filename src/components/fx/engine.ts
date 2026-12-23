// The canvas side of the ink effects: one full-screen canvas, one animation loop that
// only runs while something is alive. <Effects /> hands the canvas over with attach();
// until then every call is dropped.
import { prefersReducedMotion } from '@/hooks/useReducedMotion';
import { blotPath, blotSpecks } from '@/lib/ink';
import {
  BLOT_SHAPES,
  INK,
  admit,
  alphaOf,
  burstFlecks,
  fireworkPlan,
  rainBlots,
  shellFlecks,
  step,
  stillFlecks,
  type BurstOptions,
  type Particle,
  type Point,
  type RainOptions,
  type Shell,
} from './particles';

/** Blot shapes are drawn in a 100-unit box with the ink 38 units in radius. */
const SPRITE_BOX = 100;
const SPRITE_RADIUS = 38;

let canvas: HTMLCanvasElement | null = null;
let context: CanvasRenderingContext2D | null = null;
let ratio = 1;
let width = 0;
let height = 0;

let particles: Particle[] = [];
/** Fireworks still to go off, with the time (performance.now) each is due. */
let pending: Array<{ due: number; shell: Shell }> = [];
let frame = 0;
let last = 0;
let sprites: HTMLCanvasElement[] | null = null;

function resize(): void {
  if (!canvas) return;
  ratio = Math.min(2, window.devicePixelRatio || 1);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
}

/** A handful of blot shapes, drawn once and reused for every falling blot. */
function blotSprites(): HTMLCanvasElement[] {
  if (sprites) return sprites;
  const made: HTMLCanvasElement[] = [];
  for (let i = 0; i < BLOT_SHAPES; i++) {
    const sprite = document.createElement('canvas');
    sprite.width = SPRITE_BOX * 2;
    sprite.height = SPRITE_BOX * 2;
    const c = sprite.getContext('2d');
    if (c) {
      const seed = 0x51ab + i * 7919;
      c.scale(2, 2);
      c.fillStyle = INK;
      c.fill(new Path2D(blotPath(seed, 50, 50, SPRITE_RADIUS, { points: 12, jitter: 0.1 })));
      for (const speck of blotSpecks(seed, 50, 50, SPRITE_RADIUS)) {
        c.beginPath();
        c.arc(speck.x, speck.y, speck.r, 0, Math.PI * 2);
        c.fill();
      }
    }
    made.push(sprite);
  }
  sprites = made;
  return made;
}

function draw(c: CanvasRenderingContext2D): void {
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, width, height);
  for (const p of particles) {
    const alpha = alphaOf(p);
    if (alpha <= 0) continue;
    c.globalAlpha = alpha;
    if (p.kind === 'blot') {
      const size = (p.r / SPRITE_RADIUS) * SPRITE_BOX;
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.drawImage(blotSprites()[p.shape % BLOT_SHAPES], -size / 2, -size / 2, size, size);
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      continue;
    }
    // A fleck in flight is drawn out along its path and rounds off as it slows.
    const speed = Math.hypot(p.vx, p.vy);
    const stretch = Math.min(0.9, speed / 700);
    c.fillStyle = p.color;
    c.beginPath();
    c.ellipse(p.x, p.y, p.r * (1 + stretch), p.r * p.squash * (1 - stretch * 0.3), speed > 24 ? Math.atan2(p.vy, p.vx) : p.rot, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

function add(incoming: Particle[]): void {
  const room = admit(particles.length, incoming);
  if (room.length === 0) return;
  particles = particles.concat(room);
  wake();
}

function tick(time: number): void {
  frame = 0;
  if (!context) return;
  // A long gap (a hidden tab coming back) must not fling everything off the screen.
  const dt = Math.min(0.05, Math.max(0, (time - last) / 1000));
  last = time;

  if (pending.length > 0) {
    const due = pending.filter((entry) => entry.due <= time);
    if (due.length > 0) {
      pending = pending.filter((entry) => entry.due > time);
      for (const { shell } of due) {
        const flecks = shellFlecks({ x: shell.x, y: shell.y }, { count: shell.count, color: shell.color, power: shell.power }, Math.random);
        particles = particles.concat(admit(particles.length, flecks));
      }
    }
  }

  particles = particles.filter((p) => step(p, dt));
  draw(context);
  if (particles.length > 0 || pending.length > 0) frame = requestAnimationFrame(tick);
}

function wake(): void {
  if (frame !== 0 || !context) return;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

/** Gives the engine its canvas. Returns the function that takes it away again. */
export function attach(element: HTMLCanvasElement): () => void {
  canvas = element;
  context = element.getContext('2d');
  resize();
  window.addEventListener('resize', resize);
  return () => {
    window.removeEventListener('resize', resize);
    clear();
    if (canvas === element) {
      canvas = null;
      context = null;
    }
  };
}

export function burst(at: Point, options: BurstOptions): void {
  if (!context) return;
  add(prefersReducedMotion() ? stillFlecks(at, options, Math.random) : burstFlecks(at, options, Math.random));
}

export function rain(options: RainOptions): void {
  if (!context || prefersReducedMotion()) return;
  add(rainBlots(options, width, height, Math.random));
}

export function fireworks({ durationMs = 5000 }: { durationMs?: number }): void {
  if (!context || prefersReducedMotion()) return;
  const start = performance.now();
  pending = pending.concat(fireworkPlan(durationMs, width, height, Math.random).map((shell) => ({ due: start + shell.atMs, shell })));
  wake();
}

export function clear(): void {
  particles = [];
  pending = [];
  if (frame !== 0) cancelAnimationFrame(frame);
  frame = 0;
  if (context) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  }
}

/** For checking the effects from a test page: how much is alive right now. */
export function census(): { particles: number; pending: number; running: boolean } {
  return { particles: particles.length, pending: pending.length, running: frame !== 0 };
}
