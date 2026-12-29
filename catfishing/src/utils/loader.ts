import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { asset } from './assets';

/** Counts finished files so the loading screen shows real progress. */
export class Progress {
  private total = 0;
  private done = 0;
  constructor(private readonly onChange: (ratio: number, label: string) => void) {}
  async track<T>(label: string, job: Promise<T>): Promise<T> {
    this.total++;
    try {
      const r = await job;
      this.done++;
      this.onChange(this.done / this.total, label);
      return r;
    } catch (cause) {
      throw new Error(`Could not load ${label}`, { cause });
    }
  }
}

const gltf = new GLTFLoader();
const images = new THREE.TextureLoader();
const hdr = new HDRLoader();

export async function tex(path: string, o: { srgb?: boolean; repeat?: boolean; flipY?: boolean; aniso?: number } = {}) {
  const t = await images.loadAsync(asset(path));
  t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = o.flipY ?? false;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = o.aniso ?? 4;
  return t;
}
export async function geometries(path: string) {
  const g = await gltf.loadAsync(asset(path));
  const out: Record<string, THREE.BufferGeometry> = {};
  g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) out[o.name] = (o as THREE.Mesh).geometry; });
  return out;
}
export async function environment(path: string) {
  const t = await hdr.loadAsync(asset(path));
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
