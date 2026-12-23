// Every failure the data layer can report, in terms the screens can act on.

export type DataErrorKind =
  /** No connection, or the server did not answer. */
  | 'offline'
  /** The couple code does not match a card. */
  | 'invalid-code'
  /** The signed-in phone is not on that card. */
  | 'forbidden'
  /** Next year's card exists but has not been handed over yet. */
  | 'being-prepared'
  /** The database has not had the 2027 update applied. */
  | 'schema-outdated'
  /** A photo was refused (too large, wrong type, or the card's storage is full). */
  | 'photo-refused'
  | 'unknown';

export class DataError extends Error {
  readonly kind: DataErrorKind;
  readonly cause?: unknown;

  constructor(kind: DataErrorKind, message: string, cause?: unknown) {
    super(message);
    this.name = 'DataError';
    this.kind = kind;
    this.cause = cause;
  }
}

interface ErrorLike {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
}

function isNetworkFailure(error: ErrorLike): boolean {
  const message = (error.message ?? '').toLowerCase();
  return (
    error.name === 'TypeError' ||
    error.name === 'AuthRetryableFetchError' ||
    message.includes('failed to fetch') ||
    message.includes('load failed') ||
    message.includes('networkerror') ||
    message.includes('network request failed') ||
    error.status === 0
  );
}

/** Turns whatever Supabase or fetch threw into a DataError with plain words. */
export function toDataError(error: unknown, fallback: string): DataError {
  if (error instanceof DataError) return error;
  const e = (error ?? {}) as ErrorLike;
  const message = e.message ?? '';

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new DataError('offline', 'No connection. Check your signal and try again.', error);
  }
  if (isNetworkFailure(e)) {
    return new DataError('offline', "Couldn't reach the card. Check your signal and try again.", error);
  }
  if (/invalid couple code/i.test(message)) {
    return new DataError('invalid-code', "That code didn't match a card. Check the four groups against your partner's phone.", error);
  }
  if (/already being prepared/i.test(message)) {
    return new DataError('being-prepared', "Next year's card is being prepared. It will appear here once it has been handed over.", error);
  }
  // PostgREST: function or column not found in the schema cache.
  if (e.code === 'PGRST202' || e.code === 'PGRST204' || e.code === '42703' || e.code === '42883') {
    return new DataError('schema-outdated', 'The database is missing the 2027 update. Apply the latest migration, then reload.', error);
  }
  if (e.code === '42501' || /not authorized|permission denied|row-level security/i.test(message)) {
    return new DataError('forbidden', "This phone isn't on that card.", error);
  }
  return new DataError('unknown', fallback, error);
}
