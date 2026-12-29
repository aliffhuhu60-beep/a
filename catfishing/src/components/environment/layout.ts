import { fbm2, noise2, smooth } from '../../utils/random';

/**
 * The creek as plain maths: one source of truth for the terrain mesh, water depth, fish bounds,
 * camera clearance and plant placement. Units are metres. The creek runs from the waterfall (-Z) to
 * the usual camera side (+Z). Still water level is y = 0.
 */
export const FALL_Z = -3.7;
export const UPPER_WATER = 0.86;
/** Direction towards the sun (behind the waterfall, a little to the right). */
export const SUN: [number, number, number] = [0.375, 0.5, -0.78];

export const creekX = (z: number) => 0.38 * Math.sin(z * 0.42 + 0.4) - 0.12;
export const halfWidth = (z: number) =>
  z < FALL_Z ? 0.62 : 1.5 + 0.95 * Math.exp(-(((z - 0.2) / 2.7) ** 2)) - 0.25 * smooth(FALL_Z + 1.2, FALL_Z, z);

/** Signed distance to the shoreline: negative in the water. */
export function shore(x: number, z: number) {
  const wobble = (fbm2(x * 0.9 + 3, z * 0.9 + 11, 2) - 0.5) * 0.55;
  return Math.abs(x - creekX(z)) - halfWidth(z) + wobble;
}

export function groundHeight(x: number, z: number) {
  const d = shore(x, z);
  const fine = (fbm2(x * 2.4, z * 2.4, 3) - 0.5) * 0.09 + (noise2(x * 9, z * 9) - 0.5) * 0.018;
  let h: number;
  if (d < 0) {
    // A gentle shelf around the stepping stones, a deeper pool below the fall.
    const deep = 0.21 + 0.27 * smooth(0.2, -1.4, z) * smooth(FALL_Z - 0.2, FALL_Z + 0.5, z) + 0.05 * smooth(2, 4, z);
    h = -deep * smooth(0.02, 0.62, -d) + 0.02 + fine * 0.6;
  } else {
    h = 0.02 + 0.2 * smooth(0, 0.55, d) + 0.42 * smooth(0.5, 3.2, d) + 0.55 * smooth(3, 8, d) + fine * (1 + 1.6 * smooth(0.3, 2, d));
  }
  const step = smooth(FALL_Z + 0.16, FALL_Z - 0.16, z - 0.35 * (fbm2(x * 1.7, 4.2) - 0.5));
  const side = smooth(FALL_Z + 2.2, FALL_Z - 0.4, z) * smooth(0.2, 1.6, d);
  if (d < 0.3) h += step * (d < 0 ? UPPER_WATER + 0.1 : UPPER_WATER + 0.1);
  else h += Math.max(step, side) * (UPPER_WATER + 0.1);
  return h;
}

export interface Perch { mesh: string; x: number; z: number; top: number; scale: [number, number, number]; rot: number; radius: number }
/** Flat-topped stones the cat can stand on, left to right. Neighbours are one jump apart. */
export const PERCHES: Perch[] = [
  { mesh: 'perch3', x: -1.72, z: 0.72, top: 0.17, scale: [0.6, 1.15, 0.56], rot: 0.5, radius: 0.42 },
  { mesh: 'perch0', x: -0.55, z: 0.22, top: 0.13, scale: [0.8, 1.25, 0.82], rot: 2.5, radius: 0.42 },
  { mesh: 'perch2', x: 0.68, z: 0.62, top: 0.15, scale: [0.46, 1.0, 0.54], rot: -0.4, radius: 0.43 },
  { mesh: 'perch1', x: 1.86, z: 0.08, top: 0.18, scale: [0.6, 1.2, 0.82], rot: 1.1, radius: 0.42 },
];

export interface RockPlacement { mesh: string; x: number; y: number; z: number; s: number; rot: number; sy?: number; block?: number }
/** Hand-placed large rocks. `block` is the radius fish and camera keep clear of. */
export const ROCKS: RockPlacement[] = [
  // The waterfall's cheeks and lip
  { mesh: 'a4', x: -1.28, y: 0.22, z: -3.75, s: 0.62, rot: 0.4, sy: 1.05, block: 0.6 },
  { mesh: 'a1', x: 0.78, y: 0.3, z: -3.95, s: 0.52, rot: 1.2, sy: 1.35, block: 0.6 },
  { mesh: 'a6', x: -2.35, y: 0.42, z: -3.45, s: 0.6, rot: 2.1, block: 0.5 },
  { mesh: 'a2', x: 2.3, y: 0.42, z: -3.6, s: 0.58, rot: 0.2, block: 0.6 },
  { mesh: 'b11', x: 0.42, y: -0.12, z: -3.15, s: 0.42, rot: 2.2, block: 0.3 },
  { mesh: 'b7', x: -0.72, y: -0.16, z: -3.2, s: 0.4, rot: 0.9, block: 0.3 },
  { mesh: 'b10', x: -0.95, y: 0.52, z: -4.0, s: 0.42, rot: 0.1, sy: 0.75 },
  { mesh: 'a2', x: 1.75, y: 0.62, z: -4.0, s: 0.42, rot: 2.6, block: 0.4 },
  { mesh: 'a5', x: -2.05, y: 0.75, z: -4.15, s: 0.42, rot: 0.9 },
  { mesh: 'a3', x: 3.2, y: 0.75, z: -3.3, s: 0.5, rot: 1.9 },
  { mesh: 'a1', x: -3.3, y: 0.6, z: -3.0, s: 0.45, rot: 3.4 },
  { mesh: 'b12', x: -1.02, y: 0.62, z: -4.3, s: 0.36, rot: 1.9, sy: 0.9 },
  { mesh: 'b12', x: 0.16, y: 0.62, z: -4.25, s: 0.38, rot: 3.9, sy: 0.8 },
  // Banks
  { mesh: 'a3', x: -2.75, y: 0.1, z: -1.2, s: 0.5, rot: 0.8, block: 0.5 },
  { mesh: 'a5', x: 2.85, y: 0.08, z: -1.35, s: 0.55, rot: 2.6, block: 0.6 },
  { mesh: 'b13', x: -2.35, y: 0.05, z: -0.25, s: 0.42, rot: 1.5, block: 0.35 },
  { mesh: 'b7', x: 2.7, y: 0.12, z: 1.15, s: 0.42, rot: 0.3, block: 0.3 },
  { mesh: 'a6', x: -2.95, y: 0.02, z: 2.1, s: 0.42, rot: 4.1, block: 0.5 },
  { mesh: 'b10', x: 2.42, y: -0.05, z: 2.7, s: 0.46, rot: 5.2, block: 0.45 },
  // Midstream accents
  { mesh: 'b8', x: 1.25, y: -0.3, z: -1.75, s: 0.55, rot: 0.6, block: 0.36 },
  { mesh: 'b9', x: -1.35, y: -0.34, z: -1.9, s: 0.5, rot: 2.9, block: 0.4 },
  { mesh: 'b11', x: -1.05, y: -0.12, z: 3.3, s: 0.3, rot: 1.2, block: 0.32 },
  { mesh: 'b12', x: 0.95, y: -0.2, z: 3.9, s: 0.34, rot: 2.4, block: 0.32 },
];

export interface Circle { x: number; z: number; r: number }
export const OBSTACLES: Circle[] = [
  ...PERCHES.map((p) => ({ x: p.x, z: p.z, r: p.radius * 0.95 })),
  ...ROCKS.filter((r) => r.block).map((r) => ({ x: r.x, z: r.z, r: r.block! })),
];

/** Region where fish cruise. */
export const FISH_AREA = { z0: -2.7, z1: 2.5 };
export const waterDepth = (x: number, z: number) => -groundHeight(x, z);
export function fishCanBe(x: number, z: number, margin = 0.1) {
  if (z < FISH_AREA.z0 || z > FISH_AREA.z1 || shore(x, z) > -0.42) return false;
  for (const o of OBSTACLES) if (Math.hypot(x - o.x, z - o.z) < o.r + margin) return false;
  return true;
}
/** How much creek there is on each side, for keeping the camera out of the banks. */
export const minCameraHeight = (x: number, z: number) => Math.max(groundHeight(x, z) + 0.16, 0.1);
