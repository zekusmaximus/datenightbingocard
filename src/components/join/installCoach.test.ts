import { describe, expect, it } from 'vitest';
import { coachKind, isCardAtRest, joinAwareManifest, type CoachFacts } from './installCoach';

const iphone: CoachFacts = {
  ready: true,
  hasCard: true,
  openingSeen: true,
  dismissed: false,
  standalone: false,
  ios: true,
  canPrompt: false,
  pathname: '/',
  search: '',
  waited: true,
};
const android: CoachFacts = { ...iphone, ios: false, canPrompt: true };

describe('coachKind', () => {
  it('spells it out on an iPhone and offers the prompt elsewhere', () => {
    expect(coachKind(iphone)).toBe('ios');
    expect(coachKind(android)).toBe('prompt');
  });

  it('stays quiet in a browser that cannot install', () => {
    expect(coachKind({ ...android, canPrompt: false })).toBeNull();
  });

  it('shows at most once per phone, and never in the installed app', () => {
    expect(coachKind({ ...iphone, dismissed: true })).toBeNull();
    expect(coachKind({ ...iphone, standalone: true })).toBeNull();
    expect(coachKind({ ...android, dismissed: true })).toBeNull();
  });

  it('waits for the card, the opening and the twenty seconds', () => {
    expect(coachKind({ ...iphone, ready: false })).toBeNull();
    expect(coachKind({ ...iphone, hasCard: false })).toBeNull();
    expect(coachKind({ ...iphone, openingSeen: false })).toBeNull();
    expect(coachKind({ ...iphone, waited: false })).toBeNull();
  });

  it('never interrupts the opening or another page', () => {
    expect(coachKind({ ...iphone, pathname: '/opening' })).toBeNull();
    expect(coachKind({ ...iphone, pathname: '/settings' })).toBeNull();
    expect(coachKind({ ...android, pathname: '/give' })).toBeNull();
  });

  it('holds back while something is open on the card', () => {
    expect(coachKind({ ...iphone, search: '?sq=abc' })).toBeNull();
    expect(coachKind({ ...iphone, search: '?first=1' })).toBeNull();
  });
});

describe('isCardAtRest', () => {
  it('is the home route with no sheet and no first-night slip', () => {
    expect(isCardAtRest('/', '')).toBe(true);
    expect(isCardAtRest('/', '?clock=2026-12-31T23:59:40')).toBe(true);
    expect(isCardAtRest('/', '?sq=1')).toBe(false);
    expect(isCardAtRest('/', '?first=1')).toBe(false);
    expect(isCardAtRest('/keepers', '')).toBe(false);
  });
});

describe('joinAwareManifest', () => {
  it('carries the couple code', () => {
    expect(joinAwareManifest('u7c3-j849-jedy-m2dd')).toBe('/api/manifest?j=u7c3-j849-jedy-m2dd');
  });
});
