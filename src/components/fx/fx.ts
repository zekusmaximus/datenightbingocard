// Ink effects that any screen can ask for. The <Effects /> layer (mounted once in
// App) draws them on a full-screen canvas above everything else. Safe to call from
// anywhere, at any time: before the layer exists, or if drawing fails, nothing happens.
import * as engine from './engine';

export interface FxPoint {
  /** Viewport coordinates in CSS pixels. */
  x: number;
  y: number;
}

// An effect is decoration: it must never be the reason a tap fails.
function quietly(run: () => void): void {
  try {
    run();
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[fx] effect failed', error);
  }
}

export const fx = {
  /** A splat of ink flecks thrown outward from a point (a daub landing, a ball bursting). */
  burst(at: FxPoint, options: { count?: number; color?: string; power?: number } = {}): void {
    quietly(() => engine.burst(at, options));
  },
  /** Blots falling from the top of the screen for a moment (a line is called). */
  rain(options: { count?: number; durationMs?: number } = {}): void {
    quietly(() => engine.rain(options));
  },
  /** Bursts of ink in the upper half of the screen, like fireworks made of dauber ink. */
  fireworks(options: { durationMs?: number } = {}): void {
    quietly(() => engine.fireworks(options));
  },
  /** Clears anything still on screen. */
  clear(): void {
    quietly(() => engine.clear());
  },
};
