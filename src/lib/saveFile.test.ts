import { describe, expect, it, vi } from 'vitest';
import { saveFiles, type SaveMeans } from './saveFile';

const file = (name: string) => new File(['x'], name, { type: 'text/plain' });

function means(extra: Partial<SaveMeans> = {}) {
  return {
    ios: false,
    canShare: () => true,
    share: vi.fn(async () => undefined),
    download: vi.fn(),
    pause: vi.fn(async () => undefined),
    ...extra,
  } satisfies SaveMeans;
}

const failing = (name: string) =>
  vi.fn(async () => {
    throw new DOMException('no', name);
  });

describe('saving files', () => {
  it('downloads one by one everywhere but on an iPhone, with a pause between', async () => {
    const m = means();
    expect(await saveFiles([file('a.jpg'), file('b.jpg'), file('c.jpg')], m)).toBe('saved');
    expect(m.share).not.toHaveBeenCalled();
    expect(m.download).toHaveBeenCalledTimes(3);
    expect(m.pause).toHaveBeenCalledTimes(2);
  });

  it('hands them all to the share sheet at once on an iPhone', async () => {
    const m = means({ ios: true });
    const files = [file('a.jpg'), file('b.jpg')];
    expect(await saveFiles(files, m)).toBe('saved');
    expect(m.share).toHaveBeenCalledWith(files);
    expect(m.download).not.toHaveBeenCalled();
  });

  it('says when the person closed the share sheet, and when the phone wants another tap', async () => {
    const closed = means({ ios: true, share: failing('AbortError') });
    expect(await saveFiles([file('a.pdf')], closed)).toBe('cancelled');
    expect(closed.download).not.toHaveBeenCalled();

    const late = means({ ios: true, share: failing('NotAllowedError') });
    expect(await saveFiles([file('a.pdf')], late)).toBe('tap-again');
    expect(late.download).not.toHaveBeenCalled();
  });

  it('leaves a share sheet alone that is still open from the press before', async () => {
    const open = means({ ios: true, share: failing('InvalidStateError') });
    expect(await saveFiles([file('a.ics')], open)).toBe('cancelled');
    expect(open.download).not.toHaveBeenCalled();
  });

  it('falls back to a download when the share sheet cannot take the file', async () => {
    const refuses = means({ ios: true, canShare: () => false });
    expect(await saveFiles([file('a.json')], refuses)).toBe('saved');
    expect(refuses.download).toHaveBeenCalledTimes(1);

    const broken = means({ ios: true, share: failing('DataError') });
    expect(await saveFiles([file('a.json')], broken)).toBe('saved');
    expect(broken.download).toHaveBeenCalledTimes(1);
  });

  it('has nothing to do without files', async () => {
    const m = means({ ios: true });
    expect(await saveFiles([], m)).toBe('saved');
    expect(m.share).not.toHaveBeenCalled();
  });
});
