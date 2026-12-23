import { describe, expect, it } from 'vitest';
import { leftOutNotice, photoAlt, savingStatus, snapshotLabel, takePhotos, waitingNotice } from './PhotoPicks';

describe('takePhotos', () => {
  it('takes everything when there is room', () => {
    expect(takePhotos(['a', 'b'], 3)).toEqual({ taken: ['a', 'b'], leftOut: 0 });
  });

  it('takes the first ones, in the order chosen, up to the room there is', () => {
    expect(takePhotos(['a', 'b', 'c', 'd'], 2)).toEqual({ taken: ['a', 'b'], leftOut: 2 });
  });

  it('takes nothing when the date is full', () => {
    expect(takePhotos(['a'], 0)).toEqual({ taken: [], leftOut: 1 });
    expect(takePhotos(['a'], -1)).toEqual({ taken: [], leftOut: 1 });
  });
});

describe('leftOutNotice', () => {
  it('says what was kept, in the store’s own words for the limit', () => {
    expect(leftOutNotice(2, 3)).toEqual({ message: 'A date keeps up to 3 photos.', description: 'Adding the first two.' });
    expect(leftOutNotice(1, 3).description).toBe('Adding the first one.');
  });

  it('says how to make room when nothing could be taken', () => {
    expect(leftOutNotice(0, 3).description).toBe('Remove one to add another.');
  });
});

describe('photoAlt', () => {
  it('names the date when it is known', () => {
    expect(photoAlt('Museum late')).toBe('A photo from Museum late');
    expect(photoAlt('  Pho run ')).toBe('A photo from Pho run');
  });

  it('keeps quiet about a title this phone may not know', () => {
    expect(photoAlt(null)).toBe('A photo from this date');
    expect(photoAlt('   ')).toBe('A photo from this date');
  });
});

describe('snapshotLabel', () => {
  it('numbers the photos only when there are several', () => {
    expect(snapshotLabel('A photo from Pho run', 0, 1)).toBe('A photo from Pho run');
    expect(snapshotLabel('A photo from Pho run', 1, 3)).toBe('A photo from Pho run, 2 of 3');
  });
});

describe('savingStatus', () => {
  it('is silent when nothing is on its way', () => {
    expect(savingStatus(0)).toBe('');
  });

  it('counts the photos being saved', () => {
    expect(savingStatus(1)).toBe('Saving the photo.');
    expect(savingStatus(3)).toBe('Saving three photos.');
  });
});

describe('waitingNotice', () => {
  it('says that photos wait, and that nobody has to do anything', () => {
    expect(waitingNotice(0)).toBe('');
    expect(waitingNotice(1)).toBe("One photo hasn't been sent yet. It goes by itself as soon as it can.");
    expect(waitingNotice(3)).toBe("Three photos haven't been sent yet. They go by themselves as soon as they can.");
  });
});
