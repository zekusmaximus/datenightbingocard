import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataError, isKeptRefusal, isRefusal, toDataError } from './errors';

const FALLBACK = "That didn't save.";
const kind = (error: unknown) => toDataError(error, FALLBACK).kind;

describe('what a failed save means', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is a refusal only when the server will never take this change', () => {
    expect(isRefusal({ code: '23514', message: 'violates check constraint' })).toBe(true);
    expect(isRefusal({ code: '22001', message: 'value too long' })).toBe(true);
    expect(isRefusal({ code: 'P0001', message: 'This card is kept' })).toBe(true);
  });

  it('looks through the plain words to what the server said', () => {
    expect(isRefusal(toDataError({ code: '23514', message: 'violates check constraint' }, FALLBACK))).toBe(true);
    expect(isRefusal(toDataError({ code: 'P0001', message: 'This card is kept' }, FALLBACK))).toBe(true);
    expect(isRefusal(toDataError(new TypeError('Failed to fetch'), FALLBACK))).toBe(false);
  });

  it('is worth another try in every other case', () => {
    expect(isRefusal(new TypeError('Load failed'))).toBe(false);
    expect(isRefusal({ name: 'TimeoutError', message: 'signal timed out' })).toBe(false);
    expect(isRefusal({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(false);
    expect(isRefusal({ code: 'PGRST301', message: 'JWT expired' })).toBe(false);
    // No row to change: that says something about the sign-in, not about the change.
    expect(isRefusal({ code: 'PGRST116', message: 'no rows returned' })).toBe(false);
    expect(isRefusal(new DataError('signed-out', 'This phone is signed out.'))).toBe(false);
    expect(isRefusal(null)).toBe(false);
    expect(isRefusal(undefined)).toBe(false);
  });
});

describe('a card that was kept in the meantime', () => {
  it('is told apart from every other refusal, also through the plain words', () => {
    const kept = { code: '42501', message: 'This card is kept: its ideas can no longer be changed' };
    expect(isKeptRefusal(kept)).toBe(true);
    expect(isKeptRefusal(toDataError(kept, FALLBACK))).toBe(true);
    expect(isKeptRefusal({ code: '42501', message: 'permission denied for table squares' })).toBe(false);
    expect(isKeptRefusal({ code: '23514', message: 'violates check constraint' })).toBe(false);
    expect(isKeptRefusal(new TypeError('Failed to fetch'))).toBe(false);
    expect(isKeptRefusal(null)).toBe(false);
  });
});

describe('plain words for a failure', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('knows a lost connection by any of its names', () => {
    // Chrome, Safari, Firefox, a request given up on, and the sign-in client's own.
    expect(kind(new TypeError('Failed to fetch'))).toBe('offline');
    expect(kind(new TypeError('Load failed'))).toBe('offline');
    expect(kind({ message: 'NetworkError when attempting to fetch resource.' })).toBe('offline');
    expect(kind({ message: 'TimeoutError: signal timed out' })).toBe('offline');
    expect(kind({ name: 'AuthRetryableFetchError', message: '{}', status: 0 })).toBe('offline');
    vi.stubGlobal('navigator', { onLine: false });
    expect(kind({ code: '42501', message: 'permission denied' })).toBe('offline');
  });

  it('tells the other cases apart', () => {
    expect(kind({ message: 'Invalid couple code' })).toBe('invalid-code');
    expect(kind({ message: 'This card is kept' })).toBe('forbidden');
    expect(kind({ code: '42501', message: 'permission denied for table squares' })).toBe('forbidden');
    expect(kind({ message: "Next year's card is already being prepared" })).toBe('being-prepared');
    expect(kind({ code: 'PGRST202', message: 'Could not find the function' })).toBe('schema-outdated');
    expect(kind({ message: 'something else' })).toBe('unknown');
  });

  it('falls back to what the caller said, and keeps the cause', () => {
    const cause = { message: 'something else' };
    const error = toDataError(cause, FALLBACK);
    expect(error.message).toBe(FALLBACK);
    expect(error.cause).toBe(cause);
    expect(toDataError(error, 'Other words.')).toBe(error);
  });
});
