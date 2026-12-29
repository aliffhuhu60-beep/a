import { beforeEach, describe, expect, it, vi } from 'vitest';
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
vi.stubGlobal('sessionStorage', mem());
vi.stubGlobal('localStorage', mem());
const { useGame, remaining, isOver, visibleGroups } = await import('../../src/store/game');
const g = () => useGame.getState();

/** Plays the current plan the way the scene does. */
function play() {
  const plan = g().plan!;
  plan.attempts.forEach((a, i) => {
    g().onBeat('approach', a.participantId);
    const before = g().session!.picks.length;
    if (a.outcome === 'miss') { g().onMiss(a.participantId); expect(g().session!.picks).toHaveLength(before); expect(g().lastPick).toBeNull(); } else { g().onCaught(i, a.participantId); g().onBeat('reveal', a.participantId); expect(g().session!.picks).toHaveLength(before + 1); }
  });
  expect(g().phase).toBe('reveal');
  expect(g().lastPick!.participantId).toBe(plan.winnerId);
}
beforeEach(() => { g().clearPeople(); g().quit(); g().setMode('individual'); g().setNoRepeat(true); });

describe('individual game', () => {
  it('will not start empty', () => { expect(g().start()).toBe(false); expect(g().screen).not.toBe('game'); });
  it('selects everybody once and then finishes', () => {
    g().addMany('A\nB\nC\nD\nE\nF\nG');
    g().start();
    for (let i = 0; i < 7; i++) { play(); expect(isOver(g().session!)).toBe(i === 6); g().nextRound(); }
    expect(g().screen).toBe('results');
    expect(new Set(g().session!.picks.map((p) => p.participantId)).size).toBe(7);
  });
  it('refuses a fish that is not the planned one and records nothing', () => {
    g().addMany('A\nB\nC');
    g().start();
    const plan = g().plan!, last = plan.attempts.length - 1, other = g().people.find((p) => p.id !== plan.winnerId)!.id;
    expect(() => g().onCaught(last, other)).toThrow();
    expect(g().session!.picks).toHaveLength(0);
  });
  it('refuses to record the same catch twice in no-repeat mode', () => {
    g().addMany('A\nB\nC');
    g().start();
    play();
    expect(() => g().onCaught(g().plan!.attempts.length - 1, g().plan!.winnerId)).toThrow();
    expect(g().session!.picks).toHaveLength(1);
  });
  it('keeps going with repeats allowed', () => { g().addMany('A\nB'); g().setNoRepeat(false); g().start(); for (let i = 0; i < 9; i++) { play(); g().nextRound(); } expect(g().session!.picks).toHaveLength(9); expect(remaining(g().session!)).toHaveLength(2); });
  it('retry after an error keeps the same winner', () => { g().addMany('A\nB\nC\nD'); g().start(); const w = g().plan!.winnerId; g().fail('x'); g().retry(); expect(g().plan!.winnerId).toBe(w); expect(g().phase).toBe('hunt'); });
  it('later edits do not change the record', () => { g().addMany('A\nB'); g().start(); play(); g().finish(); g().clearPeople(); expect(g().session!.people).toHaveLength(2); });
  it('edits, clears and limits names', () => {
    g().addPerson('  Nur   Ain '); const id = g().people[0].id;
    expect(g().people[0].name).toBe('Nur Ain');
    g().editPerson(id, { name: '   ' }); expect(g().people[0].name).toBe('Nur Ain');
    g().editPerson(id, { name: 'Ain', gender: 'female' }); expect(g().people[0]).toMatchObject({ id, name: 'Ain', gender: 'female' });
    expect(g().addMany(Array.from({ length: 260 }, (_, i) => `P${i}`).join('\n'))).toEqual({ added: 199, skipped: 61 });
  });
});
describe('group game', () => {
  it('reveals fish by fish, then shows a complete line-up', () => {
    g().addMany('A\nB\nC\nD\nE'); g().setMode('groups'); g().setGroupSettings({ rule: { by: 'count', value: 2 } }); g().start();
    play(); g().nextRound(); play();
    expect(visibleGroups(g().session!).flatMap((x) => x.memberIds)).toHaveLength(2);
    g().revealRest();
    expect(g().screen).toBe('groups');
    expect(new Set(g().session!.groups.flatMap((x) => x.memberIds)).size).toBe(5);
    expect(g().session!.picks).toHaveLength(5);
    const [a, b] = g().session!.groups; g().move(a.memberIds[0], b.id);
    expect(g().session!.groups.map((x) => x.memberIds.length).sort()).toEqual([2, 3]);
    g().renameGroup(a.id, 'Otters'); g().regroup();
    expect(g().session!.groups[0].name).toBe('Otters');
    expect(new Set(g().session!.groups.flatMap((x) => x.memberIds)).size).toBe(5);
  });
});
