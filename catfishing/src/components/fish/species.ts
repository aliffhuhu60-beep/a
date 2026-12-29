import type { SpeciesId } from '../../types';

export interface Species {
  id: SpeciesId;
  label: string;
  /** Nose to tail, metres. */
  length: [number, number];
  /** Cruising speed, m/s. */
  speed: [number, number];
  /** Tail beats per metre travelled and at rest per second. */
  beat: number;
  idleBeat: number;
  /** Sideways body wave as a share of length. */
  sway: number;
  /** Wave length along the body: small = stiff, large = eel-like. */
  wave: number;
  /** How quickly it can turn (rad/s). */
  turn: number;
  /** 1 = darts and glides, 0 = steady. */
  burst: number;
  /** Half thickness beyond which geometry counts as paired fins. */
  finAt: number;
  finFlap: number;
  /** Preferred depth: 0 = near the surface, 1 = near the bed. */
  depth: [number, number];
  roughness: number;
  metalness: number;
}
export const SPECIES: Record<SpeciesId, Species> = {
  koi: { id: 'koi', label: 'Koi', length: [0.29, 0.35], speed: [0.09, 0.15], beat: 7.5, idleBeat: 0.55, sway: 0.075, wave: 5.2, turn: 1.1, burst: 0.1, finAt: 0.1, finFlap: 0.32, depth: [0.25, 0.75], roughness: 0.34, metalness: 0 },
  goldfish: { id: 'goldfish', label: 'Goldfish', length: [0.17, 0.2], speed: [0.05, 0.09], beat: 17, idleBeat: 1.1, sway: 0.1, wave: 4.2, turn: 1.7, burst: 0.25, finAt: 0.17, finFlap: 0.55, depth: [0.15, 0.55], roughness: 0.36, metalness: 0.05 },
  silver: { id: 'silver', label: 'Silver freshwater fish', length: [0.18, 0.23], speed: [0.14, 0.24], beat: 11, idleBeat: 0.9, sway: 0.055, wave: 5.8, turn: 2.6, burst: 0.85, finAt: 0.065, finFlap: 0.3, depth: [0.35, 0.95], roughness: 0.22, metalness: 0.35 },
  shubunkin: { id: 'shubunkin', label: 'Shubunkin', length: [0.2, 0.26], speed: [0.1, 0.18], beat: 11, idleBeat: 0.8, sway: 0.085, wave: 5.0, turn: 1.9, burst: 0.45, finAt: 0.065, finFlap: 0.42, depth: [0.2, 0.7], roughness: 0.32, metalness: 0.05 },
};
export const SPECIES_IDS = Object.keys(SPECIES) as SpeciesId[];
