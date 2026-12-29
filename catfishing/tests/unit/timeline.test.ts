import { describe, expect, it } from 'vitest';
import { turnBetween, tween, until, wait } from '../../src/systems/animation/timeline';
const run = (g: Generator<undefined, unknown, number>, dt: number) => { let n = 0; g.next(); while (!g.next(dt).done) n++; return n + 1; };
describe('timeline', () => {
  it('waits for the given time', () => expect(run(wait(1), 0.1)).toBeGreaterThanOrEqual(10));
  it('tweens to exactly 1', () => { let k = 0; run(tween(0.35, (x) => { k = x; }), 0.1); expect(k).toBe(1); });
  it('gives up on a condition', () => { const g = until(() => false, 0.3); g.next(); let r; while (!(r = g.next(0.1)).done); expect(r.value).toBe(false); });
  it('turns the short way', () => { expect(turnBetween(3, -3)).toBeCloseTo(0.283, 2); expect(turnBetween(0.2, 0.1)).toBeCloseTo(-0.1); });
});
