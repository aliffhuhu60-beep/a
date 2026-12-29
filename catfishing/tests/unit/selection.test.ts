import { describe, expect, it } from 'vitest';
import { seeded } from '../../src/utils/random';
import { confirmCatch, eligible, planRound, type Pick } from '../../src/systems/selection/selection';
import { secureRng } from '../../src/systems/selection/rng';
import type { Participant } from '../../src/types';

const people = (n: number): Participant[] => Array.from({ length: n }, (_, i) => ({ id: `id${i}`, name: `N${i}`, gender: 'unspecified' }));

describe('planRound', () => {
  it('gives nothing for an empty pool', () => expect(planRound([], { missChance: 0.5 })).toBeNull());
  it('has exactly one catch, last, and every miss targets someone else and changes target', () => {
    const rng = seeded(1), ids = people(5).map((p) => p.id);
    for (let i = 0; i < 4000; i++) {
      const r = planRound(ids, { missChance: 0.7, rng })!;
      expect(r.attempts.filter((a) => a.outcome === 'catch')).toHaveLength(1);
      expect(r.attempts.at(-1)).toEqual({ participantId: r.winnerId, outcome: 'catch' });
      expect(r.attempts.length).toBeLessThanOrEqual(3);
      r.attempts.forEach((a, k) => { if (k) expect(a.participantId).not.toBe(r.attempts[k - 1].participantId); if (a.outcome === 'miss') expect(a.participantId).not.toBe(r.winnerId); });
    }
  });
  it('never misses when only one person is left', () => expect(planRound(['a'], { missChance: 1 })!.attempts).toEqual([{ participantId: 'a', outcome: 'catch' }]));
  it('is uniform whatever the miss chance', () => {
    for (const missChance of [0, 0.9]) {
      const n = 6, runs = 60000, rng = seeded(7), c = new Map<string, number>();
      const ids = people(n).map((p) => p.id);
      for (let i = 0; i < runs; i++) { const w = planRound(ids, { missChance, rng })!.winnerId; c.set(w, (c.get(w) ?? 0) + 1); }
      const chi = ids.reduce((s, id) => s + ((c.get(id) ?? 0) - runs / n) ** 2 / (runs / n), 0);
      expect(chi).toBeLessThan(20.5); // p = 0.001 at 5 degrees of freedom
    }
  });
  it('honours a fixed winner and refuses one who is not eligible', () => {
    expect(planRound(['a', 'b'], { missChance: 1, winnerId: 'b' })!.winnerId).toBe('b');
    expect(() => planRound(['a'], { missChance: 0, winnerId: 'z' })).toThrow();
  });
  it('secureRng stays in range', () => { for (let i = 0; i < 2000; i++) { const v = secureRng(); expect(v >= 0 && v < 1).toBe(true); } });
});

describe('confirmCatch', () => {
  const plan = { id: 'r', winnerId: 'b', attempts: [{ participantId: 'a', outcome: 'miss' as const }, { participantId: 'b', outcome: 'catch' as const }] };
  it('accepts the planned fish only', () => {
    expect(confirmCatch(plan, 1, 'b')).toBe('b');
    expect(() => confirmCatch(plan, 1, 'a')).toThrow();
    expect(() => confirmCatch(plan, 0, 'a')).toThrow();
    expect(() => confirmCatch(plan, 2, 'b')).toThrow();
  });
});

describe('no-repeat', () => {
  it('picks everyone once, then runs dry', () => {
    const all = people(12), picks: Pick[] = [], rng = seeded(3);
    for (let i = 0; i < 12; i++) picks.push({ order: i + 1, participantId: planRound(eligible(all, picks, true).map((p) => p.id), { missChance: 0.5, rng })!.winnerId });
    expect(new Set(picks.map((p) => p.participantId)).size).toBe(12);
    expect(eligible(all, picks, true)).toHaveLength(0);
    expect(eligible(all, picks, false)).toHaveLength(12);
  });
});
