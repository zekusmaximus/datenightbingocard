// Browsers that can install the app themselves say so once, with a
// "beforeinstallprompt" event, often before the card has even loaded. This module
// catches it from the moment the app starts and keeps it until the slip needs it.
import { useSyncExternalStore } from 'react';

/** Not in TypeScript's DOM types: only Chromium browsers have it. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let saved: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function keep(event: InstallPromptEvent | null): void {
  saved = event;
  for (const listener of listeners) listener();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Holds back the browser's own banner: the slip asks once, at a quieter moment.
    event.preventDefault();
    keep(event as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => keep(null));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True once the browser has offered to install the app. */
export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => saved !== null,
    () => false,
  );
}

/** Shows the browser's install prompt. An offer can only be used once. */
export async function promptInstall(): Promise<void> {
  const event = saved;
  if (!event) return;
  keep(null);
  await event.prompt();
  await event.userChoice;
}
