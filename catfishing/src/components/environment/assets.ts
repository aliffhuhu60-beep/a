import type * as THREE from 'three';
import { environment, geometries, Progress, tex } from '../../utils/loader';

export interface Kit { geo: Record<string, THREE.BufferGeometry>; map: THREE.Texture; normalMap: THREE.Texture }
export interface CreekAssets {
  kits: Record<string, Kit>;
  ground: Record<'pebbles' | 'mud' | 'forest' | 'rock', { map: THREE.Texture; normal: THREE.Texture }>;
  bark: { map: THREE.Texture; normal: THREE.Texture };
  leaves: THREE.Texture;
  backdrop: THREE.Texture;
  hdr: THREE.DataTexture;
}
const KITS = {
  rocks_a: 'rocks', rocks_b: 'rocks', roots: 'trees', stump: 'trees', log: 'trees',
  fern: 'vegetation', nettle: 'vegetation', sorrel: 'vegetation', weed: 'vegetation', periwinkle: 'vegetation', grass: 'vegetation',
} as const;

export async function loadCreek(p: Progress, lowMemory: boolean): Promise<CreekAssets> {
  const kits: Record<string, Kit> = {};
  const jobs: Promise<unknown>[] = Object.entries(KITS).map(([name, folder]) => p.track(name, (async () => {
    const base = `environment/${folder}/${name}`;
    const [geo, map, normalMap] = await Promise.all([geometries(`${base}.glb`), tex(`${base}_diff.webp`, { srgb: true }), tex(`${base}_nor.webp`)]);
    kits[name] = { geo, map, normalMap };
  })()));
  const surface = async (slug: string) => {
    const [map, normal] = await Promise.all([tex(`textures/${slug}_diff.webp`, { srgb: true, repeat: true, aniso: 8 }), tex(`textures/${slug}_nor.webp`, { repeat: true })]);
    return { map, normal };
  };
  const [pebbles, mud, forest, rock, bark, leaves, backdrop, hdr] = await Promise.all([
    p.track('river pebbles', surface('ganges_river_pebbles')), p.track('creek mud', surface('brown_mud_leaves_01')), p.track('forest floor', surface('forrest_ground_01')), p.track('mossy rock', surface('mossy_rock')),
    p.track('tree bark', surface('bark_brown_02')), p.track('canopy', tex('environment/trees/leaves.webp', { srgb: true })),
    p.track('forest', tex(lowMemory ? 'environment/forest_backdrop_low.webp' : 'environment/forest_backdrop.webp', { srgb: true })), p.track('daylight', environment('environment/forest_1k.hdr')),
  ]);
  await Promise.all(jobs);
  return { kits, ground: { pebbles, mud, forest, rock }, bark, leaves, backdrop, hdr: hdr as THREE.DataTexture };
}
