// Things this phone remembers on its own: small preferences and what it has already
// shown. Stored in localStorage; losing it costs nothing but a repeated animation.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Persona } from '@/types';

interface PrefsState {
  /** Hall sounds on or off. */
  sound: boolean;
  /** The card this phone was last looking at. */
  activeBoardId: string | null;
  /** Cards whose opening (the ball drop) has been played or skipped on this phone. */
  openingSeen: Record<string, true>;
  /** Positions that were done the last time this phone looked at each card. */
  seenDone: Record<string, number[]>;
  /** The label the caller was last asked to stick to, if any ("outdoors", "home"...). */
  callerMood: string | null;
  /** Which person this phone is, kept here too so it survives until the card loads. */
  personaHint: Persona | null;
  /** The "add to Home Screen" coach has been dismissed. */
  installCoachDismissed: boolean;
  /** Years whose midnight moment has been shown. */
  midnightSeen: Record<string, true>;

  setSound: (on: boolean) => void;
  setActiveBoard: (id: string | null) => void;
  markOpeningSeen: (boardId: string) => void;
  forgetOpening: (boardId: string) => void;
  setSeenDone: (boardId: string, positions: number[]) => void;
  setCallerMood: (mood: string | null) => void;
  setPersonaHint: (persona: Persona | null) => void;
  dismissInstallCoach: () => void;
  markMidnightSeen: (year: number) => void;
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      sound: true,
      activeBoardId: null,
      openingSeen: {},
      seenDone: {},
      callerMood: null,
      personaHint: null,
      installCoachDismissed: false,
      midnightSeen: {},

      setSound: (sound) => set({ sound }),
      setActiveBoard: (activeBoardId) => set({ activeBoardId }),
      markOpeningSeen: (boardId) => set((s) => ({ openingSeen: { ...s.openingSeen, [boardId]: true } })),
      forgetOpening: (boardId) =>
        set((s) => {
          const next = { ...s.openingSeen };
          delete next[boardId];
          return { openingSeen: next };
        }),
      setSeenDone: (boardId, positions) => set((s) => ({ seenDone: { ...s.seenDone, [boardId]: positions } })),
      setCallerMood: (callerMood) => set({ callerMood }),
      setPersonaHint: (personaHint) => set({ personaHint }),
      dismissInstallCoach: () => set({ installCoachDismissed: true }),
      markMidnightSeen: (year) => set((s) => ({ midnightSeen: { ...s.midnightSeen, [String(year)]: true } })),
    }),
    { name: 'datebingo.prefs', version: 1 },
  ),
);
