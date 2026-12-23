// Things this phone remembers on its own: small preferences and what it has already
// shown. Stored in localStorage; losing it costs nothing but a repeated animation.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { quietStorage } from '@/lib/quietStorage';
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
  /** Cards opened for the first time on this phone, until the server has been told: when, by id. */
  openedUnsent: Record<string, string>;

  setSound: (on: boolean) => void;
  setActiveBoard: (id: string | null) => void;
  markOpeningSeen: (boardId: string) => void;
  forgetOpening: (boardId: string) => void;
  setSeenDone: (boardId: string, positions: number[]) => void;
  setCallerMood: (mood: string | null) => void;
  setPersonaHint: (persona: Persona | null) => void;
  dismissInstallCoach: () => void;
  markMidnightSeen: (year: number) => void;
  rememberOpened: (boardId: string, at: string) => void;
  forgetOpened: (boardId: string) => void;
  /** Forgets everything about any card. The phone's own settings (sound) stay. */
  forgetCards: () => void;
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
      openedUnsent: {},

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
      rememberOpened: (boardId, at) => set((s) => ({ openedUnsent: { ...s.openedUnsent, [boardId]: at } })),
      forgetOpened: (boardId) =>
        set((s) => {
          const next = { ...s.openedUnsent };
          delete next[boardId];
          return { openedUnsent: next };
        }),
      forgetCards: () =>
        set({ activeBoardId: null, openingSeen: {}, seenDone: {}, callerMood: null, personaHint: null, openedUnsent: {}, installCoachDismissed: false }),
    }),
    { name: 'datebingo.prefs', version: 1, storage: createJSONStorage(() => quietStorage) },
  ),
);
