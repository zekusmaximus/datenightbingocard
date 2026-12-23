// localStorage that never throws. A browser can refuse to store anything (its storage is
// full, or blocked for this site); the app then works from memory, and what a screen is
// in the middle of doing goes on.
export const quietStorage = {
  getItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Kept in memory until the app is closed.
    }
  },
  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nothing to remove.
    }
  },
};
