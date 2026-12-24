import { describe, expect, it } from 'vitest';
import { isMadeUpTouch, NO_TOUCH_MS } from './device';

describe('isMadeUpTouch', () => {
  it('is a touch that is over as soon as it began', () => {
    expect(isMadeUpTouch(1000, { timeStamp: 1000, pointerType: 'touch' })).toBe(true);
    expect(isMadeUpTouch(1000, { timeStamp: 1004, pointerType: 'touch' })).toBe(true);
  });

  it('can be asked more strictly, where a mistake would do something', () => {
    expect(isMadeUpTouch(1000, { timeStamp: 1002, pointerType: 'touch' }, NO_TOUCH_MS)).toBe(true);
    expect(isMadeUpTouch(1000, { timeStamp: 1009, pointerType: 'touch' }, NO_TOUCH_MS)).toBe(false);
  });

  it('is not a quick tap, and never a mouse', () => {
    expect(isMadeUpTouch(1000, { timeStamp: 1045, pointerType: 'touch' })).toBe(false);
    expect(isMadeUpTouch(1000, { timeStamp: 1000, pointerType: 'mouse' })).toBe(false);
  });
});
