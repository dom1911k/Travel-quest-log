import { describe, expect, it } from 'vitest';
import { describePending, waitLeft } from './pending';
import { windowValid } from './pending';
import type { PendingChange } from './guard';

const p = (over: Partial<PendingChange>): PendingChange => ({ id: 'a', kind: 'RELEASE', values: [], number: 0, createdAt: 0, dueAt: 0, ...over });

describe('pending changes', () => {
  it('says how long is left', () => {
    expect(waitLeft(86_400_000, 0)).toBe('24 h');
    expect(waitLeft(83_400_000, 0)).toBe('23 h 10 min');
    expect(waitLeft(30_000, 0)).toBe('1 min');
    expect(waitLeft(0, 5)).toBe('any moment now');
  });

  it('describes each kind', () => {
    const names: Record<string, string> = { 'com.google.android.youtube': 'YouTube' };
    expect(describePending(p({ kind: 'UNBLOCK', values: ['com.google.android.youtube'] }), (x) => names[x] ?? x)).toBe('Unblock YouTube');
    expect(describePending(p({ kind: 'EVENING_START', number: 17 * 60 + 30 }))).toBe('Evening window opens at 17:30');
    expect(describePending(p({ kind: 'ADD_DOMAIN', values: ['wanikani.com'] }))).toBe('Allow wanikani.com in the web screen');
    expect(describePending(p({ kind: 'RELEASE' }))).toBe('Release the guard');
  });
});

describe('evening window settings', () => {
  it('needs the latest start after the evening start', () => {
    expect(windowValid(18 * 60, 22 * 60 + 30)).toBe(true);
    expect(windowValid(18 * 60, 30)).toBe(true);
    expect(windowValid(22 * 60, 21 * 60)).toBe(false);
    expect(windowValid(18 * 60, 18 * 60)).toBe(false);
    expect(windowValid(18 * 60, 5 * 60)).toBe(false);
  });
});
