import { describe, expect, it } from 'vitest';
import { offlineNotices, waitingText } from './offlineNotice';

const fine = { offline: false, unsent: 0, schemaReady: true };

describe('waitingText', () => {
  it('agrees with the number', () => {
    expect(waitingText(1)).toBe('1 change is waiting to be sent.');
    expect(waitingText(3)).toBe('3 changes are waiting to be sent.');
  });
});

describe('offlineNotices', () => {
  it('says nothing when everything is fine', () => {
    expect(offlineNotices(fine)).toEqual([]);
  });

  it('says the card is the last copy when there is no connection', () => {
    expect(offlineNotices({ ...fine, offline: true })).toEqual([
      { key: 'offline', text: 'No connection. This is the last copy of your card.', canSend: false },
    ]);
  });

  it('offers to send what is waiting', () => {
    expect(offlineNotices({ ...fine, unsent: 1 })).toEqual([
      { key: 'unsent', text: '1 change is waiting to be sent.', canSend: true },
    ]);
    expect(offlineNotices({ ...fine, unsent: 3 })).toEqual([
      { key: 'unsent', text: '3 changes are waiting to be sent.', canSend: true },
    ]);
  });

  it('keeps to one line when edits are waiting for a connection', () => {
    expect(offlineNotices({ ...fine, offline: true, unsent: 2 })).toEqual([
      { key: 'unsent', text: 'No connection. 2 changes are waiting to be sent.', canSend: true },
    ]);
  });

  it('adds the database notice to whatever else is true', () => {
    const text = 'The database is missing the 2027 update. Some things will not work until it is applied.';
    expect(offlineNotices({ ...fine, schemaReady: false })).toEqual([{ key: 'schema', text, canSend: false }]);
    expect(offlineNotices({ offline: true, unsent: 0, schemaReady: false }).map((l) => l.key)).toEqual(['offline', 'schema']);
  });
});
