import { describe, expect, it } from 'vitest';
import seed from '../../seed-quests.json';
import {
  MAX_REROLLS,
  arrivalFor,
  browsable,
  drawNext,
  drawOrder,
  drawView,
  freshDraw,
  proposal,
  seededRng,
  shortlistFor,
  somethingElse,
  stayAt,
  stayForCity,
  stays,
  type DrawState,
} from './shortlist';
import { mergeQuests, tripFromSeed, type Answers, type Quest, type Seed } from './trip';

const trip = tripFromSeed(seed as Seed);
const all = mergeQuests([], (seed as Seed).quests!, 0).quests;
const ref = (city: string, from?: string) => stays(trip).find((r) => r.stay.city === city && (!from || r.from === from))!;
const q = (over: Partial<Quest>): Quest => ({ id: 'x', city: 'kagoshima', category: 'food', title: 'X', status: 'open', source: 'seed', addedAt: 0, ...over });
const dry: Answers = { weather: 'dry', energy: 'high', time: 'full', who: 'risa' };

describe('stays', () => {
  it('treats Tokyo at the start and at the end as two stays', () => {
    const tokyo = stays(trip).filter((r) => r.stay.city === 'tokyo');
    expect(tokyo.map((r) => r.key)).toEqual(['tokyo:2026-12-10', 'tokyo:2027-01-07']);
    expect(stayAt(trip, '2026-12-12')?.key).toBe('tokyo:2026-12-10');
    expect(stayAt(trip, '2027-01-09')?.key).toBe('tokyo:2027-01-07');
    // On a travel day you're in the stay you arrive at.
    expect(stayAt(trip, '2026-12-14')?.key).toBe('kagoshima:2026-12-14');
    expect(stayForCity(trip, 'tokyo', '2026-12-20')?.key).toBe('tokyo:2027-01-07');
  });

  it('asks on the first day of a stay, or from 18:00 the evening before', () => {
    expect(arrivalFor(trip, '2026-12-14', 9)?.key).toBe('kagoshima:2026-12-14');
    expect(arrivalFor(trip, '2026-12-13', 17)).toBeUndefined();
    expect(arrivalFor(trip, '2026-12-13', 18)?.key).toBe('kagoshima:2026-12-14');
    // 01:00 still belongs to the evening before (the day turns at 04:00).
    expect(arrivalFor(trip, '2026-12-13', 1)?.key).toBe('kagoshima:2026-12-14');
    expect(arrivalFor(trip, '2026-12-15', 20)).toBeUndefined();
    // The evening of an arrival day that's also the eve of the next stay: the next one.
    expect(arrivalFor(trip, '2026-12-09', 19)?.key).toBe('tokyo:2026-12-10');
  });
});

describe('the shortlist', () => {
  it('proposes up to 2 regional food, 1 nature or onsen and 1 photo', () => {
    const p = proposal(all, trip, ref('kagoshima'));
    expect(p.mine).toEqual([]);
    const cats = p.seeds.map((x) => x.category);
    expect(cats.filter((c) => c === 'food')).toHaveLength(2);
    expect(cats.filter((c) => c === 'photo')).toHaveLength(1);
    expect(p.seeds.filter((x) => x.category === 'food').every((x) => x.city === 'kagoshima')).toBe(true);
    // Kagoshima has no nature quest of its own: a bath or sunset from "anywhere" fills in.
    expect(p.seeds.some((x) => x.city === 'any' && /onsen|sento|sunset/i.test(x.title))).toBe(true);
    expect(p.seeds.length).toBeLessThanOrEqual(4);
    // The same every time.
    expect(proposal([...all].reverse(), trip, ref('kagoshima')).seeds.map((x) => x.id)).toEqual(p.seeds.map((x) => x.id));
  });

  it('always has your own quests, and no seeds once you have six or more', () => {
    const mine = (n: number) => Array.from({ length: n }, (_, i) => q({ id: `my-${i}`, source: 'mine' }));
    const two = proposal([...all, ...mine(2)], trip, ref('kagoshima'));
    expect(two.mine).toHaveLength(2);
    expect(two.mine.length + two.seeds.length).toBeLessThanOrEqual(6);
    expect(two.seeds).toHaveLength(4);
    const five = proposal([...all, ...mine(5)], trip, ref('kagoshima'));
    expect(five.seeds).toHaveLength(1);
    const eight = proposal([...all, ...mine(8)], trip, ref('kagoshima'));
    expect(eight.mine).toHaveLength(8);
    expect(eight.seeds).toEqual([]);
    // A quest of yours for another city isn't on this one.
    expect(proposal([...all, q({ id: 'my-b', source: 'mine', city: 'beppu' })], trip, ref('kagoshima')).mine).toEqual([]);
  });

  it('keeps what you picked per stay, with your own always in', () => {
    const t1 = ref('tokyo', '2026-12-10');
    const t2 = ref('tokyo', '2027-01-07');
    const tokyoFood = all.filter((x) => x.city === 'tokyo' && x.category === 'food').map((x) => x.id);
    const pick = { ids: tokyoFood.slice(0, 3), at: 1 };
    expect(shortlistFor(all, trip, t1, pick).map((x) => x.id)).toEqual(tokyoFood.slice(0, 3));
    // The second Tokyo stay has its own (here: none yet, so the proposal).
    expect(shortlistFor(all, trip, t2).map((x) => x.id)).toEqual(proposal(all, trip, t2).seeds.map((x) => x.id));
    // A quest you add later joins; skipping falls back to the proposal.
    const added = [...all, q({ id: 'my-new', source: 'mine', city: 'tokyo' })];
    expect(shortlistFor(added, trip, t1, pick)[0].id).toBe('my-new');
    expect(shortlistFor(all, trip, t1, { ids: [], skipped: true, at: 1 })).toEqual(shortlistFor(all, trip, t1));
  });

  it('leaves out done, dismissed and out-of-date quests everywhere', () => {
    const k = ref('kagoshima');
    const p = proposal(all, trip, k).seeds;
    const gone = all.map((x) => (x.id === p[0].id ? { ...x, status: 'done' as const } : x.id === p[1].id ? { ...x, status: 'dismissed' as const } : x));
    const again = proposal(gone, trip, k).seeds.map((x) => x.id);
    expect(again).not.toContain(p[0].id);
    expect(again).not.toContain(p[1].id);
    expect(shortlistFor(gone, trip, k, { ids: [p[0].id, p[1].id, p[2].id], at: 1 }).map((x) => x.id)).toEqual([p[2].id]);
    expect(browsable(gone, trip, k).map((x) => x.id)).not.toContain(p[0].id);
    // A New Year quest is not on the Kagoshima stay in December.
    const ny = q({ id: 'ny', dateHint: '2027-01-01' });
    expect(browsable([...all, ny], trip, k).map((x) => x.id)).not.toContain('ny');
  });
});

describe('Give me a day: drawing', () => {
  const ctx = { day: '2026-12-15', cities: ['kagoshima'], carDay: false };

  it('draws from the shortlist first, then the rest of the city, never photos or excluded ones', () => {
    const short = shortlistFor(all, trip, ref('kagoshima'));
    const order = drawOrder(all, ctx, dry, short, new Set(), seededRng('a'));
    // The shortlisted ones that fit the answers come first.
    const fitting = short.filter((x) => order.some((o) => o.id === x.id));
    expect(fitting.length).toBeGreaterThan(0);
    expect(new Set(order.slice(0, fitting.length).map((x) => x.id))).toEqual(new Set(fitting.map((x) => x.id)));
    expect(order.some((x) => x.category === 'photo')).toBe(false);
    expect(order.every((x) => x.city === 'kagoshima' || x.city === 'any')).toBe(true);
    const ex = drawOrder(all, ctx, dry, short, new Set([order[0].id]), seededRng('a'));
    expect(ex.map((x) => x.id)).not.toContain(order[0].id);
    // Done and dismissed never.
    const gone = all.map((x) => (x.id === order[1].id ? { ...x, status: 'dismissed' as const } : x));
    expect(drawOrder(gone, ctx, dry, short, new Set(), seededRng('a')).map((x) => x.id)).not.toContain(order[1].id);
  });

  it('never shows the same category twice in a row, unless nothing else is left', () => {
    const order = [q({ id: 'f1' }), q({ id: 'f2' }), q({ id: 'f3' }), q({ id: 'w1', category: 'wildcard', city: 'any' }), q({ id: 'w2', category: 'wildcard', city: 'any' })];
    expect(drawNext(order, new Set(), undefined, 5).map((x) => x.id)).toEqual(['f1', 'w1', 'f2', 'w2', 'f3']);
    expect(drawNext(order, new Set(['f1']), order[1], 1).map((x) => x.id)).toEqual(['w1']);
    expect(drawNext([q({ id: 'a' }), q({ id: 'b' })], new Set(), q({ id: 'c' }), 2).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('allows "Something else" twice a day, then three side by side and no more', () => {
    const order = [q({ id: 'f1' }), q({ id: 'w1', category: 'wildcard' }), q({ id: 'f2' }), q({ id: 'w2', category: 'wildcard' }), q({ id: 'f3' }), q({ id: 'w3', category: 'wildcard' })];
    let { view, state } = drawView(order, freshDraw('2026-12-15'), 'k');
    expect(view).toMatchObject({ kind: 'one', quest: { id: 'f1' } });
    state = somethingElse(order, state, 'today');
    ({ view, state } = drawView(order, state, 'k'));
    expect(view).toMatchObject({ kind: 'one', quest: { id: 'w1' } });
    state = somethingElse(order, state, 'today');
    expect(state.rerolls).toBe(MAX_REROLLS);
    ({ view, state } = drawView(order, state, 'k'));
    expect(view.kind).toBe('three');
    const three = view.kind === 'three' ? view.quests.map((x) => x.id) : [];
    expect(three).toEqual(['f2', 'w2', 'f3']);
    // No more: pressing again changes nothing, and new answers give three again, not a reroll.
    expect(somethingElse(order, state, 'today')).toBe(state);
    const other = drawView(order, state, 'other answers');
    expect(other.view.kind).toBe('three');
    expect(other.state.rerolls).toBe(2);
    // "Not today" ones stay away for the day, whatever the answers.
    expect(other.view.kind === 'three' && other.view.quests.map((x) => x.id)).not.toContain('f1');
  });

  it('remembers the day: the same view comes back, and a new day starts fresh', () => {
    const order = [q({ id: 'f1' }), q({ id: 'w1', category: 'wildcard' }), q({ id: 'f2' })];
    const first = drawView(order, freshDraw('d'), 'k');
    const s1: DrawState = somethingElse(order, first.state, 'never');
    // "Not for me" was dismissed: it's gone from the order next time.
    const back = drawView(order.slice(1), s1, 'k');
    expect(back.view).toMatchObject({ kind: 'one', quest: { id: 'w1' } });
    expect(back.state.notToday).toEqual([]);
    expect(drawView(order, freshDraw('d2'), 'k').view).toMatchObject({ kind: 'one', quest: { id: 'f1' } });
  });

  it('never offers a solo quest for a day with Risa, and the reverse', () => {
    for (let i = 0; i < 20; i++) {
      for (const s of drawOrder(all, ctx, dry, [], new Set(), seededRng(`r${i}`))) expect(s.with).not.toBe('solo');
      for (const s of drawOrder(all, ctx, { ...dry, who: 'solo' }, [], new Set(), seededRng(`s${i}`))) expect(s.with).not.toBe('risa');
    }
  });
});
