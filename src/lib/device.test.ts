import { describe, expect, it } from 'vitest';
import { isMadeUpTouch } from './device';

describe('isMadeUpTouch', () => {
  it('is a touch that is over as soon as it began', () => {
    expect(isMadeUpTouch(1000, { timeStamp: 1000, pointerType: 'touch' })).toBe(true);
    expect(isMadeUpTouch(1000, { timeStamp: 1004, pointerType: 'touch' })).toBe(true);
  });

  it('is not a quick tap, and never a mouse', () => {
    expect(isMadeUpTouch(1000, { timeStamp: 1045, pointerType: 'touch' })).toBe(false);
    expect(isMadeUpTouch(1000, { timeStamp: 1000, pointerType: 'mouse' })).toBe(false);
  });
});
