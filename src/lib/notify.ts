// Short messages that slide in at the top. Errors say what happened and how to fix
// it; nothing apologises, nothing is vague.
import { toast } from 'sonner';
import { DataError } from '@/data/errors';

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
  /** Something just happened that can be taken back for a few seconds. */
  undo(message: string, onUndo: () => void, seconds = 8): void {
    toast(message, { duration: seconds * 1000, action: { label: 'Undo', onClick: onUndo } });
  },
};
