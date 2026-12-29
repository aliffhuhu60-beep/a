import type { Participant } from '../../types';
import { pick, secureRng, type Rng } from './rng';

/** One strike at one fish. Decided before anything moves on screen. */
export interface Attempt { participantId: string; outcome: 'miss' | 'catch' }
/** Zero or more misses, then exactly one catch. */
export interface RoundPlan { id: string; attempts: Attempt[]; winnerId: string }
export interface Pick { order: number; participantId: string }

export function eligible(people: readonly Participant[], picks: readonly Pick[], noRepeat: boolean): Participant[] {
  if (!noRepeat) return [...people];
  const taken = new Set(picks.map((p) => p.participantId));
  return people.filter((p) => !taken.has(p.id));
}

export interface PlanOptions {
  /** Chance that an attempt before the catch is a miss. */
  missChance: number;
  maxMisses?: number;
  rng?: Rng;
  /** Group mode knows the order in advance; then only the misses are drawn here. */
  winnerId?: string;
}
let serial = 0;

/**
 * The winner is drawn first, uniformly, from everyone eligible. Misses are drawn afterwards from the
 * others, so a miss can never shift the odds. Each miss is followed by a different target.
 */
export function planRound(ids: readonly string[], { missChance, maxMisses = 2, rng = secureRng, winnerId }: PlanOptions): RoundPlan | null {
  if (ids.length === 0) return null;
  if (winnerId !== undefined && !ids.includes(winnerId)) throw new Error('The planned winner is not eligible');
  const winner = winnerId ?? pick(ids, rng);
  const misses: Attempt[] = [];
  while (misses.length < maxMisses && rng() < missChance) {
    const previous = misses.at(-1)?.participantId;
    const others = ids.filter((id) => id !== winner && id !== previous);
    if (others.length === 0) break;
    misses.push({ participantId: pick(others, rng), outcome: 'miss' });
  }
  return { id: `round-${++serial}`, attempts: [...misses, { participantId: winner, outcome: 'catch' }], winnerId: winner };
}

/**
 * The gate between animation and result. The scene reports which fish the cat is holding; it counts
 * only if that fish carries the planned participant. Anything else is refused.
 */
export function confirmCatch(plan: RoundPlan, attemptIndex: number, fishParticipantId: string): string {
  const a = plan.attempts[attemptIndex];
  if (!a || a.outcome !== 'catch') throw new Error('This attempt was not a catch');
  if (a.participantId !== fishParticipantId || plan.winnerId !== fishParticipantId) throw new Error('The caught fish does not carry the planned participant');
  return a.participantId;
}
