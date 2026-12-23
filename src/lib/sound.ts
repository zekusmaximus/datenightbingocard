// Hall sounds: synthesised with WebAudio, no files. Every cue has a visual twin,
// because iPhones mute web audio on the silent switch.
// Placeholder implementation: the effects work replaces the bodies, the names stay.

export type Cue =
  /** A ball ticking past a notch; a small paper tick. */
  | 'tick'
  /** The dauber landing. */
  | 'thock'
  /** A burst: the ball, a seal breaking. */
  | 'pop'
  /** Ink dragged through a line. */
  | 'streak'
  /** A line is called. */
  | 'bingo'
  /** The cage turning. */
  | 'rattle'
  /** A ball rolling out. */
  | 'roll'
  /** One beat of the countdown. */
  | 'count'
  /** Zero. */
  | 'midnight'
  /** Foil coming off. */
  | 'scratch';

/** Call from a tap, once, so the browser allows sound. Safe to call repeatedly. */
export function unlockAudio(): void {}

/** Plays a cue if sound is on (see usePrefs().sound). Never throws. */
export function play(_cue: Cue, _options: { volume?: number; pitch?: number } = {}): void {}

/** A short buzz where the phone supports it (Android). Never throws. */
export function buzz(_pattern: number | number[] = 20): void {}
