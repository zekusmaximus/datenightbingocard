import { describe, expect, it } from 'vitest';
import { dragAxis, draggedBy, turnFor, turnedIndex } from './PhotoTurn';

describe('dragAxis', () => {
  it('has no direction until the finger has moved a little', () => {
    expect(dragAxis(3, -4)).toBeNull();
  });

  it('goes with the larger movement', () => {
    expect(dragAxis(20, 6)).toBe('x');
    expect(dragAxis(-20, 6)).toBe('x');
    expect(dragAxis(5, 30)).toBe('y');
    expect(dragAxis(5, -30)).toBe('y');
  });
});

describe('turnFor', () => {
  it('turns to the next photo on a long drag to the left', () => {
    expect(turnFor(-120, 390, 600)).toBe('next');
  });

  it('turns back on a long drag to the right', () => {
    expect(turnFor(120, 390, 600)).toBe('previous');
  });

  it('settles back after a short, slow drag', () => {
    expect(turnFor(-40, 390, 600)).toBeNull();
    expect(turnFor(30, 390, 900)).toBeNull();
  });

  it('turns on a quick flick even when it is short', () => {
    expect(turnFor(-40, 390, 60)).toBe('next');
  });

  it('ignores a twitch', () => {
    expect(turnFor(-10, 390, 5)).toBeNull();
  });

  it('asks for less travel on a narrow phone, but never less than a thumb', () => {
    expect(turnFor(-64, 320, 800)).toBe('next');
    expect(turnFor(-47, 200, 800)).toBeNull();
  });
});

describe('turnedIndex', () => {
  it('moves to the neighbour', () => {
    expect(turnedIndex(0, 3, 'next')).toBe(1);
    expect(turnedIndex(2, 3, 'previous')).toBe(1);
  });

  it('stays at either end', () => {
    expect(turnedIndex(2, 3, 'next')).toBe(2);
    expect(turnedIndex(0, 3, 'previous')).toBe(0);
  });

  it('stays put without a turn', () => {
    expect(turnedIndex(1, 3, null)).toBe(1);
  });

  it('copes with a single photo', () => {
    expect(turnedIndex(0, 1, 'next')).toBe(0);
    expect(turnedIndex(0, 0, 'next')).toBe(0);
  });
});

describe('draggedBy', () => {
  it('follows the finger between photos', () => {
    expect(draggedBy(-90, 0, 3)).toBe(-90);
    expect(draggedBy(90, 1, 3)).toBe(90);
  });

  it('resists past the first and the last photo', () => {
    expect(draggedBy(90, 0, 3)).toBe(30);
    expect(draggedBy(-90, 2, 3)).toBe(-30);
    expect(draggedBy(-90, 0, 1)).toBe(-30);
  });
});
