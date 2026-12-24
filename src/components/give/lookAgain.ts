// "What does the card say now?", asked of the server rather than of this phone.
import { useCard } from '@/stores/card';

/** Fetches the cards. False when no answer came: what this phone shows may be out of date. */
export async function lookAgain(): Promise<boolean> {
  const asked = Date.now();
  const heard = () => {
    const { offline, syncedAt } = useCard.getState();
    return !offline && syncedAt !== null && syncedAt >= asked;
  };
  const { refresh } = useCard.getState();
  try {
    await refresh();
    // An app that is still starting answers with the cards it had already fetched.
    if (!heard()) await refresh();
  } catch {
    return false;
  }
  return heard();
}
