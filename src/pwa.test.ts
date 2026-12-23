import { describe, expect, it } from 'vitest';
import { busyNow } from './pwa';

/** A page with this element focused and, optionally, something open over the card. */
function page({ hidden = false, focused = null, open = false }: { hidden?: boolean; focused?: Record<string, unknown> | null; open?: boolean } = {}) {
  return {
    visibilityState: hidden ? 'hidden' : 'visible',
    activeElement: focused,
    querySelector: () => (open ? {} : null),
  } as unknown as Document;
}

describe('when a new build may load', () => {
  it('may at rest on the card', () => {
    expect(busyNow(page(), '/')).toBe(false);
    expect(busyNow(page({ focused: { tagName: 'BUTTON' } }), '/keepers')).toBe(false);
  });

  it('may not during the opening', () => {
    expect(busyNow(page(), '/opening')).toBe(true);
    expect(busyNow(page(), '/opening/')).toBe(true);
  });

  it('may not while someone is typing', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) expect(busyNow(page({ focused: { tagName } }), '/give')).toBe(true);
    expect(busyNow(page({ focused: { tagName: 'DIV', isContentEditable: true } }), '/give')).toBe(true);
  });

  it('may not over an open square or a moment that is playing', () => {
    expect(busyNow(page({ open: true }), '/')).toBe(true);
  });

  it('may whenever nobody is looking', () => {
    expect(busyNow(page({ hidden: true, open: true, focused: { tagName: 'INPUT' } }), '/opening')).toBe(false);
  });
});
