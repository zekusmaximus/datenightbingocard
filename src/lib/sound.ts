// Hall sounds: synthesised with WebAudio, no files. Every cue has a visual twin,
// because iPhones mute web audio on the silent switch.
import { usePrefs } from '@/stores/prefs';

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

/** How long each cue sounds, in seconds, to the end of its tail. */
export const CUE_SECONDS: Record<Cue, number> = {
  tick: 0.025,
  thock: 0.13,
  pop: 0.11,
  streak: 0.36,
  bingo: 1.3,
  rattle: 0.95,
  roll: 0.5,
  count: 0.09,
  midnight: 2.6,
  scratch: 0.07,
};

const SILENT = 0.0001;

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** One second of white noise per context, shared by every cue that needs grit. */
function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

/**
 * A gain that rises to `peak` over `attack` seconds and is silent again by `duration`.
 * The fall is a natural decay for most of the way, then a straight run to nothing, so
 * the sound really lasts about as long as it says and never ends on a click.
 */
function envelope(ctx: BaseAudioContext, out: AudioNode, at: number, peak: number, attack: number, duration: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(SILENT, at);
  gain.gain.linearRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(peak * 0.06, at + attack + (duration - attack) * 0.8);
  gain.gain.linearRampToValueAtTime(0, at + duration);
  gain.connect(out);
  return gain;
}

interface Tone {
  type?: OscillatorType;
  from: number;
  /** Where the pitch ends up, if it moves. */
  to?: number;
  /** How long the pitch takes to get there (defaults to the whole note). */
  glide?: number;
  peak: number;
  attack?: number;
  duration: number;
}

function tone(ctx: BaseAudioContext, out: AudioNode, at: number, { type = 'sine', from, to, glide, peak, attack = 0.002, duration }: Tone): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(to, at + (glide ?? duration));
  osc.connect(envelope(ctx, out, at, peak, attack, duration));
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

interface Hiss {
  filter: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
  peak: number;
  attack?: number;
  duration: number;
}

/** Filtered noise: clicks, grit, a sweep. */
function hiss(ctx: BaseAudioContext, out: AudioNode, at: number, { filter, from, to, q = 0.8, peak, attack = 0.001, duration }: Hiss): void {
  const source = ctx.createBufferSource();
  source.buffer = noiseOf(ctx);
  source.loop = true;
  const shape = ctx.createBiquadFilter();
  shape.type = filter;
  shape.Q.value = q;
  shape.frequency.setValueAtTime(from, at);
  if (to !== undefined) shape.frequency.exponentialRampToValueAtTime(to, at + duration);
  source.connect(shape);
  shape.connect(envelope(ctx, out, at, peak, attack, duration));
  // A different stretch of the buffer each time, so repeats do not sound stamped out.
  source.start(at, Math.random() * 0.6);
  source.stop(at + duration + 0.02);
}

type Voice = (ctx: BaseAudioContext, out: AudioNode, at: number, pitch: number) => void;

// Gains are set by ear and by measurement: every cue peaks near 0.25 or under, and
// midnight, the biggest sound in the app, a little over.
const VOICES: Record<Cue, Voice> = {
  tick(ctx, out, at, pitch) {
    hiss(ctx, out, at, { filter: 'highpass', from: 3200, peak: 0.2, duration: 0.012 });
    tone(ctx, out, at, { type: 'triangle', from: 1750 * pitch, peak: 0.09, attack: 0.001, duration: 0.022 });
  },

  thock(ctx, out, at, pitch) {
    tone(ctx, out, at, { from: 168 * pitch, to: 52 * pitch, glide: 0.1, peak: 0.24, attack: 0.004, duration: 0.125 });
    hiss(ctx, out, at, { filter: 'lowpass', from: 900, peak: 0.12, attack: 0.002, duration: 0.03 });
  },

  pop(ctx, out, at, pitch) {
    hiss(ctx, out, at, { filter: 'highpass', from: 2600, peak: 0.14, duration: 0.008 });
    tone(ctx, out, at, { from: 360 * pitch, to: 980 * pitch, glide: 0.06, peak: 0.19, duration: 0.1 });
  },

  streak(ctx, out, at, pitch) {
    hiss(ctx, out, at, { filter: 'bandpass', from: 420 * pitch, to: 3400 * pitch, q: 2.2, peak: 0.8, attack: 0.1, duration: 0.35 });
  },

  bingo(ctx, out, at, pitch) {
    // E major, rolled upward like a hand across three hall bells.
    const notes = [659.25, 830.61, 987.77];
    hiss(ctx, out, at, { filter: 'highpass', from: 4200, peak: 0.06, duration: 0.02 });
    notes.forEach((note, i) => {
      const start = at + i * 0.05;
      tone(ctx, out, start, { from: note * pitch, peak: 0.075, attack: 0.004, duration: 1.2 - i * 0.05 });
      tone(ctx, out, start, { type: 'triangle', from: note * 2 * pitch, peak: 0.022, attack: 0.003, duration: 0.5 });
    });
  },

  rattle(ctx, out, at, pitch) {
    // A dozen balls knocking round the cage: never evenly spaced.
    const times = Array.from({ length: 12 }, () => Math.random()).sort((a, b) => a - b);
    for (const fraction of times) {
      const start = at + fraction * 0.86;
      const duration = 0.014 + Math.random() * 0.014;
      hiss(ctx, out, start, { filter: 'bandpass', from: (1600 + Math.random() * 2600) * pitch, q: 3, peak: 0.2 + Math.random() * 0.25, duration });
      tone(ctx, out, start, { from: (820 + Math.random() * 520) * pitch, peak: 0.03 + Math.random() * 0.04, attack: 0.001, duration: duration + 0.012 });
    }
  },

  roll(ctx, out, at, pitch) {
    hiss(ctx, out, at, { filter: 'lowpass', from: 260 * pitch, to: 110 * pitch, q: 0.7, peak: 1.1, attack: 0.06, duration: 0.45 });
    tone(ctx, out, at, { from: 64 * pitch, to: 44 * pitch, peak: 0.1, attack: 0.05, duration: 0.45 });
  },

  count(ctx, out, at, pitch) {
    // A woodblock: two partials that do not agree, and a knock.
    hiss(ctx, out, at, { filter: 'bandpass', from: 1900 * pitch, q: 4, peak: 0.3, duration: 0.012 });
    tone(ctx, out, at, { from: 1040 * pitch, peak: 0.15, attack: 0.001, duration: 0.075 });
    tone(ctx, out, at, { from: 1568 * pitch, peak: 0.06, attack: 0.001, duration: 0.04 });
  },

  midnight(ctx, out, at, pitch) {
    tone(ctx, out, at, { from: 124 * pitch, to: 40 * pitch, glide: 0.36, peak: 0.26, attack: 0.006, duration: 0.7 });
    hiss(ctx, out, at, { filter: 'lowpass', from: 520, peak: 0.25, attack: 0.003, duration: 0.09 });
    // D major across two octaves, rolled, ringing on after the thump has gone.
    const notes = [587.33, 739.99, 880, 1174.66, 1479.98];
    notes.forEach((note, i) => {
      const start = at + i * 0.035;
      tone(ctx, out, start, { from: note * pitch, peak: 0.046, attack: 0.005, duration: 2.4 - i * 0.035 });
      tone(ctx, out, start, { type: 'triangle', from: note * 2 * pitch, peak: 0.012, attack: 0.004, duration: 1 });
    });
    hiss(ctx, out, at + 0.05, { filter: 'bandpass', from: 2600, to: 7200, q: 1.2, peak: 0.1, attack: 0.3, duration: 1.6 });
  },

  scratch(ctx, out, at, pitch) {
    // Two overlapping scrapes a hair apart: one alone sounds like a click.
    hiss(ctx, out, at, { filter: 'bandpass', from: (2300 + Math.random() * 900) * pitch, q: 0.9, peak: 0.22, attack: 0.004, duration: 0.045 });
    hiss(ctx, out, at + 0.018, { filter: 'bandpass', from: (3400 + Math.random() * 900) * pitch, q: 1.4, peak: 0.16, attack: 0.003, duration: 0.045 });
  },
};

/**
 * Schedules a cue on any audio context, live or offline. `play` is the door the app
 * uses; this one exists so a cue can be rendered to samples and checked.
 */
export function scheduleCue(
  ctx: BaseAudioContext,
  cue: Cue,
  options: { volume?: number; pitch?: number } = {},
  destination: AudioNode = ctx.destination,
): void {
  const out = ctx.createGain();
  out.gain.value = Math.min(2, Math.max(0, options.volume ?? 1));
  out.connect(destination);
  // A few milliseconds ahead, so the first envelope point is never already in the past.
  VOICES[cue](ctx, out, ctx.currentTime + 0.004, options.pitch && options.pitch > 0 ? options.pitch : 1);
}

let context: AudioContext | null = null;
let primed = false;

function contextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const legacy = (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return window.AudioContext ?? legacy ?? null;
}

/** Call from a tap, once, so the browser allows sound. Safe to call repeatedly. */
export function unlockAudio(): void {
  try {
    if (context && primed && context.state === 'running') return;
    // With sound off there is no reason to open an output at all.
    if (!usePrefs.getState().sound) return;
    if (!context) {
      const Context = contextClass();
      if (!Context) return;
      context = new Context({ latencyHint: 'interactive' });
      primed = false;
    }
    if (context.state !== 'running') void context.resume().catch(() => undefined);
    if (!primed) {
      // iOS opens the output only once something has played inside a gesture.
      const blip = context.createBufferSource();
      blip.buffer = context.createBuffer(1, 1, context.sampleRate);
      blip.connect(context.destination);
      blip.start(0);
      primed = true;
    }
  } catch {
    // No sound is never a reason to break a tap.
  }
}

/** Plays a cue if sound is on (see usePrefs().sound). Never throws. */
export function play(cue: Cue, options: { volume?: number; pitch?: number } = {}): void {
  try {
    if (!usePrefs.getState().sound || !context) return;
    if (context.state !== 'running') {
      // Coming back from the background leaves the context paused; the next cue will sound.
      void context.resume().catch(() => undefined);
      return;
    }
    scheduleCue(context, cue, options);
  } catch {
    // Silence is an acceptable failure.
  }
}

/** A short buzz where the phone supports it (Android). Never throws. */
export function buzz(pattern: number | number[] = 20): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch {
    // Some browsers refuse outside a gesture.
  }
}

// Most screens never call unlockAudio themselves, and the context has to be woken from
// a gesture: any tap or key will do. Cheap once the context is running.
if (typeof window !== 'undefined') {
  for (const gesture of ['pointerup', 'touchend', 'click', 'keydown'] as const) {
    window.addEventListener(gesture, unlockAudio, { capture: true, passive: true });
  }
  // Turning sound on is itself a tap: open the output there and then, not one tap later.
  usePrefs.subscribe((state, before) => {
    if (state.sound && !before.sound) unlockAudio();
  });
}
