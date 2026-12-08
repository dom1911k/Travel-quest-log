import { describe, expect, it } from 'vitest';
import { partOfDay, todaySections } from './todayOrder';

describe('Today through the day', () => {
  it('splits the day at 04:00, 11:00 and 18:00', () => {
    expect([4, 7, 10].map(partOfDay)).toEqual(['morning', 'morning', 'morning']);
    expect([11, 14, 17].map(partOfDay)).toEqual(['day', 'day', 'day']);
    expect([18, 21, 23, 0, 3].map(partOfDay)).toEqual(['evening', 'evening', 'evening', 'evening', 'evening']);
  });

  it('puts the sit first in the morning, then the one thing', () => {
    const s = todaySections(7);
    expect(s.indexOf('habits')).toBeLessThan(s.indexOf('thing'));
    expect(s).not.toContain('thisEvening');
  });

  it('puts the one thing first during the day', () => {
    expect(todaySections(13)[0]).toBe('thing');
  });

  it('opens with "This evening" from 18:00 until the reset', () => {
    for (const h of [18, 20, 23, 0, 3]) {
      const s = todaySections(h);
      expect(s[0]).toBe('thisEvening');
      // Tomorrow's pick lives inside "This evening" then.
      expect(s).not.toContain('tomorrow');
    }
  });
});
