// What the strip at the top of the app says when the card and the server are out of
// step. Nothing at all when everything is fine.

export interface StepState {
  /** Showing the last saved copy because the server could not be reached. */
  offline: boolean;
  /** Squares with edits that have not been sent yet. */
  unsent: number;
  /** False when the database has not had the 2027 update applied. */
  schemaReady: boolean;
}

export interface NoticeLine {
  key: 'offline' | 'unsent' | 'schema';
  text: string;
  /** This line offers "Send now". */
  canSend: boolean;
}

/** "1 change is waiting to be sent." / "3 changes are waiting to be sent." */
export function waitingText(unsent: number): string {
  return unsent === 1 ? '1 change is waiting to be sent.' : `${unsent} changes are waiting to be sent.`;
}

export function offlineNotices({ offline, unsent, schemaReady }: StepState): NoticeLine[] {
  const lines: NoticeLine[] = [];
  if (unsent > 0) {
    // With edits waiting, they are the news: one line, so the strip stays slim.
    lines.push({ key: 'unsent', text: offline ? `No connection. ${waitingText(unsent)}` : waitingText(unsent), canSend: true });
  } else if (offline) {
    lines.push({ key: 'offline', text: 'No connection. This is the last copy of your card.', canSend: false });
  }
  if (!schemaReady) {
    lines.push({
      key: 'schema',
      text: 'The database is missing the 2027 update. Some things will not work until it is applied.',
      canSend: false,
    });
  }
  return lines;
}
