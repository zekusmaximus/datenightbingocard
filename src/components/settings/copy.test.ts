import { describe, expect, it } from 'vitest';
import type { Photo, Square } from '@/types';
import { exportFileName, photoExtension, photoFileNames, possessive, savedPhotosText, slugify, stepStatus, storageFraction, storageLine } from './copy';

const MB = 1024 * 1024;

describe('stepStatus', () => {
  it('says one thing at a time', () => {
    expect(stepStatus({ offline: false, unsent: 0 })).toBe('Up to date.');
    expect(stepStatus({ offline: true, unsent: 0 })).toBe('No connection. Showing the saved copy.');
    expect(stepStatus({ offline: false, unsent: 1 })).toBe('1 change waiting to be sent.');
    expect(stepStatus({ offline: false, unsent: 3 })).toBe('3 changes waiting to be sent.');
    expect(stepStatus({ offline: true, unsent: 2 })).toBe('No connection. 2 changes waiting to be sent.');
  });
});

describe('storage', () => {
  it('prints megabytes plainly', () => {
    expect(storageLine(0)).toBe('0 MB of 250 MB used.');
    expect(storageLine(20_000)).toBe('Less than 0.1 MB of 250 MB used.');
    expect(storageLine(0.42 * MB)).toBe('0.4 MB of 250 MB used.');
    expect(storageLine(9.96 * MB)).toBe('10 MB of 250 MB used.');
    expect(storageLine(123.4 * MB)).toBe('123 MB of 250 MB used.');
  });

  it('fills the bar in proportion and never past the end', () => {
    expect(storageFraction(0)).toBe(0);
    expect(storageFraction(125 * MB)).toBe(0.5);
    expect(storageFraction(900 * MB)).toBe(1);
    expect(storageFraction(-5)).toBe(0);
  });
});

describe('names', () => {
  it('makes a possessive', () => {
    expect(possessive('Ashley')).toBe("Ashley's");
    expect(possessive(' Jeff ')).toBe("Jeff's");
  });

  it('names the export after the day', () => {
    expect(exportFileName('2027-03-14')).toBe('date-bingo-2027-03-14.json');
  });

  it('slugs a title', () => {
    expect(slugify('Museum, late!')).toBe('museum-late');
    expect(slugify("Ashley's Café crawl")).toBe('ashleys-cafe-crawl');
    expect(slugify('  ')).toBe('');
    expect(slugify(null)).toBe('');
    expect(slugify('one two three four five six seven eight nine ten eleven').length).toBeLessThanOrEqual(40);
    expect(slugify('one two three four five six seven eight nine ten eleven')).toBe('one-two-three-four-five-six-seven-eight');
  });

  it('picks an extension', () => {
    expect(photoExtension({ mime: 'image/jpeg', storage_path: 'a/b' })).toBe('jpg');
    expect(photoExtension({ mime: 'image/webp', storage_path: 'a/b.jpg' })).toBe('webp');
    expect(photoExtension({ mime: 'application/octet-stream', storage_path: 'a/b.JPEG' })).toBe('jpg');
    expect(photoExtension({ mime: '', storage_path: 'a/b' })).toBe('jpg');
  });
});

function square(overrides: Partial<Square>): Square {
  return { id: 's1', board_id: 'b', position: 0, title: 'Museum, late', status: 'completed', completed_at: '2027-03-14', is_free: false, ...overrides } as Square;
}

function photo(overrides: Partial<Photo>): Photo {
  return {
    id: 'p1',
    board_id: 'b',
    square_id: 's1',
    storage_path: 'b/s1/p1.jpg',
    thumb_path: null,
    mime: 'image/jpeg',
    bytes: 1000,
    width: null,
    height: null,
    uploaded_at: '2027-03-15T10:00:00Z',
    uploaded_by: null,
    ...overrides,
  };
}

describe('photoFileNames', () => {
  it('names photos by the day of the date, the idea and a counter', () => {
    const names = photoFileNames(
      [photo({ id: 'p2', uploaded_at: '2027-03-15T11:00:00Z' }), photo({ id: 'p1' })],
      [square({})],
    );
    expect(names.map((n) => n.name)).toEqual(['2027-03-14-museum-late-1.jpg', '2027-03-14-museum-late-2.jpg']);
    expect(names[0].photo.id).toBe('p1');
  });

  it('never gives two photos the same name', () => {
    const names = photoFileNames(
      [photo({ id: 'p1' }), photo({ id: 'p2', square_id: 's2' })],
      [square({}), square({ id: 's2' })],
    );
    expect(new Set(names.map((n) => n.name)).size).toBe(2);
  });

  it('uses the upload day when the date has no day', () => {
    const [named] = photoFileNames([photo({ uploaded_at: '2027-06-02T16:00:00Z' })], [square({ completed_at: null })]);
    expect(named.name).toMatch(/^2027-06-0[123]-museum-late-1\.jpg$/);
  });

  it('keeps a sealed square’s words out of the name', () => {
    const [named] = photoFileNames([photo({})], [square({ title: 'Secret picnic' })], () => true);
    expect(named.name).toBe('2027-03-14-surprise-1.jpg');
  });

  it('has a name for the free space and for a square with no words', () => {
    expect(photoFileNames([photo({})], [square({ title: null, is_free: true })])[0].name).toBe('2027-03-14-free-space-1.jpg');
    expect(photoFileNames([photo({})], [square({ title: '' })])[0].name).toBe('2027-03-14-date-1.jpg');
    expect(photoFileNames([photo({ square_id: 'gone', uploaded_at: '2027-03-14T12:00:00' })], [])[0].name).toBe('2027-03-14-date-1.jpg');
  });
});

describe('savedPhotosText', () => {
  it('says how many were saved', () => {
    expect(savedPhotosText(1, 0)).toBe('Saved 1 photo.');
    expect(savedPhotosText(12, 0)).toBe('Saved 12 photos.');
    expect(savedPhotosText(10, 2)).toBe("Saved 10 photos. 2 couldn't be fetched. Check your connection and try again.");
    expect(savedPhotosText(0, 4)).toBe("Couldn't fetch the photos. Check your connection and try again.");
    expect(savedPhotosText(0, 0)).toBe('There are no photos to save yet.');
  });
});
