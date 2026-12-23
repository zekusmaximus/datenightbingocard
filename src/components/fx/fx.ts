// Ink effects that any screen can ask for. The <Effects /> layer (mounted once in
// App) draws them on a full-screen canvas above everything else.
// Placeholder implementation: the effects work replaces the bodies, the names stay.

export interface FxPoint {
  /** Viewport coordinates in CSS pixels. */
  x: number;
  y: number;
}

export const fx = {
  /** A splat of ink flecks thrown outward from a point (a daub landing, a ball bursting). */
  burst(_at: FxPoint, _options: { count?: number; color?: string; power?: number } = {}): void {},
  /** Blots falling from the top of the screen for a moment (a line is called). */
  rain(_options: { count?: number; durationMs?: number } = {}): void {},
  /** Bursts of ink in the upper half of the screen, like fireworks made of dauber ink. */
  fireworks(_options: { durationMs?: number } = {}): void {},
  /** Clears anything still on screen. */
  clear(): void {},
};
