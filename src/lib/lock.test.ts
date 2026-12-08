import { describe, expect, it } from 'vitest';
import { lockEnd, lockLabel } from './lock';

const t = (s: string) => new Date(s).getTime();

describe('locking the rules', () => {
  it('ends at 04:00 after the chosen days, never after the trip end', () => {
    expect(lockEnd(t('2026-12-14T10:00'), 7, '2027-01-11')).toBe(t('2026-12-21T04:00'));
    // 02:00 still belongs to the day before.
    expect(lockEnd(t('2026-12-15T02:00'), 7, '2027-01-11')).toBe(t('2026-12-21T04:00'));
    expect(lockEnd(t('2027-01-08T09:00'), 7, '2027-01-11')).toBe(t('2027-01-11T04:00'));
    expect(lockEnd(t('2026-12-14T10:00'), null, '2027-01-11')).toBe(t('2027-01-11T04:00'));
    expect(lockEnd(t('2026-12-14T10:00'), null, '')).toBeNull();
    expect(lockEnd(t('2027-01-11T09:00'), 3, '2027-01-11')).toBeNull();
  });

  it('reads like "Mon, Dec 21 · 04:00"', () => {
    expect(lockLabel(t('2026-12-21T04:00'))).toBe('Mon, Dec 21 · 04:00');
  });
});
