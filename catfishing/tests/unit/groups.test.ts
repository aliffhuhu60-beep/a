import { en } from '../../src/i18n/en';
import { ms } from '../../src/i18n/ms';
import { describe, expect, it } from 'vitest';
import { seeded } from '../../src/utils/random';
import { formGroups, genderCounts, groupCount, groupSizes, isComplete, moveMember, pairsOf, repeatedPairs } from '../../src/systems/groups/groups';
import type { Gender, Participant } from '../../src/types';

const make = (m: number, f: number, u = 0): Participant[] => [...Array(m).fill('male'), ...Array(f).fill('female'), ...Array(u).fill('unspecified')].map((gender: Gender, i) => ({ id: `p${i}`, name: `P${i}`, gender }));
const spread = (a: number[]) => Math.max(...a) - Math.min(...a);

describe('group maths', () => {
  it('clamps the number of groups', () => {
    expect(groupCount(0, { by: 'count', value: 3 })).toBe(0);
    expect(groupCount(2, { by: 'count', value: 5 })).toBe(2);
    expect(groupCount(10, { by: 'size', value: 4 })).toBe(3);
    expect(groupCount(10, { by: 'size', value: 0 })).toBe(10);
    expect(groupCount(3, { by: 'size', value: 50 })).toBe(1);
  });
  it('spreads the remainder', () => { expect(groupSizes(10, 3)).toEqual([4, 3, 3]); expect(en.setup.sizes(10, 3, [4, 3])).toBe('10 people in 3 groups of 4 or 3'); expect(ms.setup.sizes(10, 3, [4, 3])).toContain('3 kumpulan'); });
});

describe('formGroups', () => {
  it('never drops or repeats anyone and stays even, for all sizes', () => {
    const rng = seeded(11);
    for (let n = 1; n <= 41; n++) for (const value of [1, 2, 3, 4, 7]) for (const by of ['count', 'size'] as const) for (const balance of [true, false]) {
      const people = make(Math.floor(n / 2), Math.floor(n / 3), n - Math.floor(n / 2) - Math.floor(n / 3)), g = formGroups(people, { rule: { by, value }, balance, rng });
      expect(isComplete(g, people)).toBe(true);
      expect(spread(g.map((x) => x.memberIds.length))).toBeLessThanOrEqual(1);
      if (balance) for (const k of ['male', 'female', 'unspecified'] as const) expect(spread(g.map((x) => genderCounts(x, people)[k]))).toBeLessThanOrEqual(1);
    }
  });
  it('handles nobody', () => expect(formGroups([], { rule: { by: 'count', value: 2 }, balance: true })).toEqual([]));
  it('avoids earlier team-mates and keeps the balance', () => {
    const rng = seeded(5), people = make(8, 8);
    let first = formGroups(people, { rule: { by: 'count', value: 4 }, balance: true, rng }), plain = 0, avoided = 0;
    for (let i = 0; i < 40; i++) {
      const seen = pairsOf([first]);
      plain += repeatedPairs(formGroups(people, { rule: { by: 'count', value: 4 }, balance: true, rng }), seen);
      const next = formGroups(people, { rule: { by: 'count', value: 4 }, balance: true, avoid: [first], rng });
      avoided += repeatedPairs(next, seen);
      expect(isComplete(next, people)).toBe(true);
      expect(next.every((g) => genderCounts(g, people).male === 2)).toBe(true);
      first = next;
    }
    expect(avoided).toBeLessThan(plain * 0.35);
  });
  it('moves people without losing them', () => {
    const people = make(3, 3), g = formGroups(people, { rule: { by: 'count', value: 2 }, balance: false }), id = g[0].memberIds[0], h = moveMember(g, id, g[1].id);
    expect(h[1].memberIds).toContain(id);
    expect(isComplete(h, people)).toBe(true);
    expect(moveMember(g, 'ghost', g[1].id)).toEqual(g);
    expect(moveMember(g, id, 'nowhere')).toEqual(g);
  });
});
