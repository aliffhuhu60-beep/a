import type { CatId, ClipName } from '../../types';

/** Personality drives timing and odds of *how* a turn plays out. It never influences who is picked. */
export interface CatProfile {
  id: CatId;
  name: string;
  title: string;
  personality: string;
  traits: string[];
  /** Fur look: hair length multiplier, how flat the coat lies, root darkness. */
  fur: { length: number; lie: number; root: number; density: number; tint: number };
  scale: number;
  behaviour: {
    observe: [number, number];
    crouch: [number, number];
    /** Chance of using a paw-swat rather than a leap. */
    swat: number;
    /** Chance that a missed fish also means an (always harmless) dip in the creek. */
    slip: number;
    /** Chance of playing with the water before hunting. */
    playful: number;
    tempo: number;
    restClip: ClipName;
    voice: number;
  };
}

export const CATS: Record<CatId, CatProfile> = {
  oyen: {
    id: 'oyen', name: 'Oyen', title: 'The Curious Hunter',
    personality: 'Follows every ripple, tilts his head at all of them, and leaps before he has quite finished thinking.',
    traits: ['Quick pounces', 'Sometimes clumsy', 'Easily delighted'],
    fur: { length: 1.15, lie: 0.7, root: 0.5, density: 6.4, tint: 0.17 }, scale: 1.0,
    behaviour: { observe: [0.9, 1.7], crouch: [0.7, 1.2], swat: 0.25, slip: 0.34, playful: 0.25, tempo: 1.08, restClip: 'idle', voice: 1.0 },
  },
  hitam: {
    id: 'hitam', name: 'Hitam', title: 'The Silent Stalker',
    personality: 'Waits longer than you think possible. Then it is already over.',
    traits: ['Patient watcher', 'Precise paw swats', 'Rarely gets wet'],
    fur: { length: 0.62, lie: 1.0, root: 0.62, density: 6.6, tint: 0.5 }, scale: 1.04,
    behaviour: { observe: [1.7, 2.7], crouch: [1.3, 2.1], swat: 0.55, slip: 0.1, playful: 0.04, tempo: 0.94, restClip: 'sit', voice: 0.82 },
  },
  puteh: {
    id: 'puteh', name: 'Puteh', title: 'The Playful Explorer',
    personality: 'Came to splash. If a fish turns up as well, so much the better.',
    traits: ['Plays with water', 'Surprise jumps', 'Big fluffy shake'],
    fur: { length: 2.3, lie: 0.62, root: 0.55, density: 5.2, tint: 0.09 }, scale: 0.98,
    behaviour: { observe: [0.8, 2.0], crouch: [0.5, 1.3], swat: 0.4, slip: 0.42, playful: 0.6, tempo: 1.02, restClip: 'play', voice: 1.18 },
  },
};
export const CAT_IDS = Object.keys(CATS) as CatId[];
