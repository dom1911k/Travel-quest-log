import { describe, expect, it } from 'vitest';
import { isAppPhoto, thumbPath, unreferenced } from './photoPaths';

describe('thumbnails', () => {
  it('sit next to the app copies', () => {
    expect(thumbPath('photos/lx3k-9a.jpg')).toBe('photos/thumbs/lx3k-9a.jpg');
  });
  it('are the photo itself for anything else', () => {
    expect(thumbPath('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA');
    expect(thumbPath('photos/thumbs/x.jpg')).toBe('photos/thumbs/x.jpg');
    expect(isAppPhoto('photos/../x.jpg')).toBe(false);
  });
});

describe('deleting photo files', () => {
  const refs = {
    quests: [{ photos: ['photos/q1.jpg', 'photos/shared.jpg'] }, { photo: 'photos/old.jpg' }],
    moments: [{ photos: ['photos/m1.jpg'] }],
    days: [{ journalPhoto: 'photos/j.jpg' }, {}],
  };
  it('only deletes what nothing shows any more', () => {
    expect(unreferenced(['photos/gone.jpg', 'photos/shared.jpg', 'photos/j.jpg', 'photos/old.jpg', 'photos/gone.jpg'], refs)).toEqual(['photos/gone.jpg']);
  });
  it('never touches data URLs or paths outside photos/', () => {
    expect(unreferenced(['data:image/jpeg;base64,AA', 'diag/app.jsonl', 'photos/thumbs/x.jpg'], refs)).toEqual([]);
  });
});
