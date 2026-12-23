// Timed steps inside one beat. A beat may move on its own (a card held for two
// seconds, a ball falling); the show as a whole never does. Everything scheduled is
// dropped when the beat ends, and a step that throws ends the show instead of
// leaving it stuck.
export interface Timeline {
  at: (ms: number, step: () => void) => void;
  clear: () => void;
}

export function timeline(onError: (error: unknown) => void): Timeline {
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  return {
    at(ms, step) {
      timers.push(
        setTimeout(() => {
          try {
            step();
          } catch (error) {
            onError(error);
          }
        }, ms),
      );
    },
    clear() {
      for (const timer of timers) clearTimeout(timer);
      timers.length = 0;
    },
  };
}
