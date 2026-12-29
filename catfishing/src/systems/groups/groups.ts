import type { Gender, Participant } from '../../types';
import { secureRng, shuffle, type Rng } from '../selection/rng';

export interface Group { id: string; name: string; memberIds: string[] }
export interface GroupRule { by: 'count' | 'size'; value: number }
export interface GroupOptions { rule: GroupRule; balance: boolean; /** Earlier line-ups whose pairings should be avoided. */ avoid?: readonly Group[][]; rng?: Rng }

/** How many groups a rule gives for n people: never more groups than people, never fewer than one. */
export function groupCount(n: number, { by, value }: GroupRule): number {
  if (n <= 0) return 0;
  const v = Math.max(1, Math.floor(value) || 1);
  return Math.min(n, Math.max(1, by === 'count' ? v : Math.round(n / v)));
}
/** Sizes differ by at most one; the remainder goes to the first groups. */
export function groupSizes(n: number, groups: number): number[] {
  return Array.from({ length: groups }, (_, i) => Math.floor(n / groups) + (i < n % groups ? 1 : 0));
}
export function describeSizes(n: number, rule: GroupRule): string {
  const sizes = groupSizes(n, groupCount(n, rule));
  if (!sizes.length) return 'Add people to see the group sizes';
  return `${n} ${n === 1 ? 'person' : 'people'} in ${sizes.length} ${sizes.length === 1 ? 'group' : 'groups'} of ${[...new Set(sizes)].join(' or ')}`;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export function repeatedPairs(groups: readonly { memberIds: string[] }[], seen: ReadonlySet<string>) {
  let n = 0;
  for (const g of groups) for (let i = 0; i < g.memberIds.length; i++) for (let j = i + 1; j < g.memberIds.length; j++) if (seen.has(pairKey(g.memberIds[i], g.memberIds[j]))) n++;
  return n;
}
export function pairsOf(lineups: readonly (readonly Group[])[]) {
  const s = new Set<string>();
  for (const l of lineups) for (const g of l) for (let i = 0; i < g.memberIds.length; i++) for (let j = i + 1; j < g.memberIds.length; j++) s.add(pairKey(g.memberIds[i], g.memberIds[j]));
  return s;
}

/**
 * Deals people round the table. When balancing, each gender is shuffled on its own and the blocks are
 * dealt one after another without a break, so every group's total and every gender's count per group
 * differ by at most one, which is the best possible. Unspecified is simply a block of its own.
 */
export function formGroups(people: readonly Participant[], { rule, balance, avoid = [], rng = secureRng }: GroupOptions): Group[] {
  const n = groupCount(people.length, rule);
  if (n === 0) return [];
  const deck = balance
    ? shuffle<Gender>(['male', 'female', 'unspecified'], rng).flatMap((g) => shuffle(people.filter((p) => p.gender === g), rng))
    : shuffle(people, rng);
  const seats: Participant[][] = Array.from({ length: n }, () => []);
  deck.forEach((p, i) => seats[i % n].push(p));
  if (avoid.length && n > 1) separate(seats, pairsOf(avoid), balance, rng);
  return seats.map((s, i) => ({ id: `group-${i + 1}`, name: `Group ${i + 1}`, memberIds: s.map((p) => p.id) }));
}

/** Swaps like for like between groups while that lowers the number of repeated pairings. */
function separate(seats: Participant[][], seen: ReadonlySet<string>, balance: boolean, rng: Rng) {
  const cost = (p: Participant, g: Participant[], not: Participant) => g.reduce((s, q) => s + (q !== not && q !== p && seen.has(pairKey(p.id, q.id)) ? 1 : 0), 0);
  for (let pass = 0, better = true; better && pass < 30; pass++) {
    better = false;
    const spots = shuffle(seats.flatMap((g, gi) => g.map((_, pi) => [gi, pi] as const)), rng);
    for (const [ga, ia] of spots) {
      let best = 0, at: readonly [number, number] | null = null;
      const a = seats[ga][ia];
      for (const [gb, ib] of spots) {
        const b = seats[gb][ib];
        if (gb === ga || (balance && a.gender !== b.gender)) continue;
        const gain = cost(a, seats[ga], a) + cost(b, seats[gb], b) - cost(a, seats[gb], b) - cost(b, seats[ga], a);
        if (gain > best) { best = gain; at = [gb, ib]; }
      }
      if (at) { [seats[ga][ia], seats[at[0]][at[1]]] = [seats[at[0]][at[1]], seats[ga][ia]]; better = true; }
    }
  }
}

/** Moves one person. Returns the same list if there is nothing to move. */
export function moveMember(groups: readonly Group[], memberId: string, toGroupId: string): Group[] {
  const from = groups.find((g) => g.memberIds.includes(memberId));
  if (!from || from.id === toGroupId || !groups.some((g) => g.id === toGroupId)) return [...groups];
  return groups.map((g) => {
    if (g.id === from.id) return { ...g, memberIds: g.memberIds.filter((id) => id !== memberId) };
    if (g.id === toGroupId) return { ...g, memberIds: [...g.memberIds, memberId] };
    return g;
  });
}
export function genderCounts(group: { memberIds: string[] }, people: readonly Participant[]): Record<Gender, number> {
  const c: Record<Gender, number> = { male: 0, female: 0, unspecified: 0 }, by = new Map(people.map((p) => [p.id, p.gender]));
  for (const id of group.memberIds) c[by.get(id) ?? 'unspecified']++;
  return c;
}
/** Everyone exactly once? Used as a guard before a line-up is shown. */
export function isComplete(groups: readonly Group[], people: readonly Participant[]) {
  const all = groups.flatMap((g) => g.memberIds);
  return all.length === people.length && new Set(all).size === all.length && people.every((p) => all.includes(p.id));
}
