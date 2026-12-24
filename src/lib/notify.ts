// Short messages that slide in at the top. Errors say what happened and how to fix
// it; nothing apologizes, nothing is vague.
import { toast } from 'sonner';
import { DataError } from '@/data/errors';
import './notify.css';

interface AskChoices {
  description?: string;
  act?: string;
  onAct?: () => void | 'stay';
  end: string;
  onEnd: () => void;
  /** Nothing has to be decided now: it leaves by itself after this long. */
  seconds?: number;
}

export const notify = {
  /** Something worked and it is worth saying. */
  done(message: string, description?: string): void {
    toast(message, { description });
  },
  /** Something failed. Pass the error itself where there is one. */
  error(error: unknown, fallback = "That didn't work. Try again."): void {
    const message = error instanceof DataError ? error.message : typeof error === 'string' ? error : fallback;
    toast.error(message);
  },
  info(message: string, description?: string): void {
    toast(message, { description });
  },
  /** Something happened that the person may want to answer with one tap. */
  offer(message: string, label: string, onTap: () => void, seconds = 14): void {
    toast(message, { duration: seconds * 1000, action: { label, onClick: onTap } });
  },
  /**
   * Something the person has to decide on: it stays until one of the two is tapped (or it
   * is pushed aside, which decides nothing), unless it comes with a number of seconds. The
   * same id replaces the notice. Without `act` there is only the way to end it. An onAct
   * that returns "stay" leaves the notice up.
   */
  ask(id: string, message: string, choices: AskChoices): void {
    const { description, act, onAct, end, onEnd, seconds } = choices;
    const ending = { label: end, onClick: onEnd };
    toast(message, {
      id,
      description,
      // Beside two buttons there is no room for the words: they stand under them (notify.css).
      className: act ? 'notice-with-two' : undefined,
      duration: seconds ? seconds * 1000 : Infinity,
      action: act
        ? {
            label: act,
            onClick: (event) => {
              if (onAct?.() === 'stay') event.preventDefault();
            },
          }
        : ending,
      cancel: act ? ending : undefined,
    });
  },
  /** Takes a notice made with ask() away again. */
  settle(id: string): void {
    toast.dismiss(id);
  },
  /** Takes every notice away: something is about to begin that nothing may lie across. */
  clear(): void {
    toast.dismiss();
  },
  /** Something just happened that can be taken back for a few seconds. */
  undo(message: string, onUndo: () => void, seconds = 8): void {
    toast(message, { duration: seconds * 1000, action: { label: 'Undo', onClick: onUndo } });
  },
};
