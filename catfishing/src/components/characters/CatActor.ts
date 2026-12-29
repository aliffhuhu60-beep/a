import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CatId, ClipName, Quality } from '../../types';
import { asset } from '../../utils/assets';
import { CATS } from './catalog';
import { furUniforms, makeFurMaterial, makeSkinMaterial, type FurUniforms } from './furMaterial';

export const FUR_LAYERS: Record<Quality, number> = { low: 9, medium: 18, high: 30 };

interface CatAssets { gltf: GLTF; coat: THREE.Texture; iris: THREE.Texture; sclera: THREE.Texture; mask: THREE.Texture; clips: Map<string, THREE.AnimationClip>; }
const cache = new Map<CatId, Promise<CatAssets>>();

async function texture(url: string, srgb: boolean) {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.flipY = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Loads one cat. To replace a cat, drop new files at these paths (see README, "Replacing a cat"). */
export function loadCat(id: CatId): Promise<CatAssets> {
  let p = cache.get(id);
  if (!p) {
    const dir = `characters/${id}`;
    p = (async () => {
      const loader = new GLTFLoader();
      const [gltf, anim, coat, iris, sclera, mask] = await Promise.all([
        loader.loadAsync(asset(`${dir}/${id}.glb`)), loader.loadAsync(asset('animations/cat-clips.glb')),
        texture(asset(`${dir}/coat.webp`), true), texture(asset(`${dir}/iris.webp`), true),
        texture(asset('characters/sclera.webp'), true), texture(asset('characters/fur-mask.webp'), false),
      ]);
      return { gltf, coat, iris, sclera, mask, clips: new Map(anim.animations.map((c) => [c.name, c])) };
    })();
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

const NECK = ['neck1', 'neck2', 'head'] as const;
const LOOPING = new Set<ClipName>(['idle', 'sit', 'walk', 'run', 'stalk', 'crouch', 'hold', 'swim', 'play']);
/** Ground speed (m/s) at which each gait's paws do not slide. */
export const GAIT_SPEED: Partial<Record<ClipName, number>> = { walk: 0.454, run: 2.273, stalk: 0.182, swim: 0.42 };

const q = new THREE.Quaternion(), qp = new THREE.Quaternion(), qr = new THREE.Quaternion();
const v = new THREE.Vector3(), v2 = new THREE.Vector3(), e = new THREE.Euler();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const m4 = new THREE.Matrix4();

/** A living cat: skeleton, clip blending, fur, gaze and small secondary motion. Knows nothing about names or picks. */
export class CatActor {
  readonly root = new THREE.Group();
  readonly bones: Record<string, THREE.Bone> = {};
  readonly mixer: THREE.AnimationMixer;
  readonly uniforms: FurUniforms;
  current: ClipName = 'idle';
  /** World point the cat watches, or null to relax. */
  gaze: THREE.Vector3 | null = null;
  gazeStrength = 1;
  wet = 0;
  private actions = new Map<ClipName, THREE.AnimationAction>();
  private furMesh!: THREE.SkinnedMesh;
  private fur: THREE.InstancedBufferGeometry;
  private yaw = 0;
  private pitch = 0;
  /** Neck and head as the clip left them. The mixer skips bones whose clip value did not change, so the gaze must be undone by hand. */
  private rest = new Map<THREE.Bone, THREE.Quaternion>();
  private time = Math.random() * 10;
  private disposables: { dispose(): void }[] = [];

  static async create(id: CatId, quality: Quality) {
    return new CatActor(id, await loadCat(id), quality);
  }

  private constructor(readonly id: CatId, a: CatAssets, quality: Quality) {
    const prof = CATS[id];
    const scene = cloneSkinned(a.gltf.scene);
    this.root.add(scene);
    this.root.scale.setScalar(prof.scale);
    this.uniforms = furUniforms(a.mask);
    this.uniforms.uLength.value = prof.fur.length;
    this.uniforms.uLie.value = prof.fur.lie;
    this.uniforms.uRoot.value = prof.fur.root;
    this.uniforms.uDensity.value = prof.fur.density;
    this.uniforms.uTint.value = prof.fur.tint;
    let skin!: THREE.SkinnedMesh;
    const meshes: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones[o.name] = o as THREE.Bone;
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
    });
    for (const o of meshes) {
      o.frustumCulled = false;
      const mat = o.material as THREE.MeshStandardMaterial;
      if (o.name === 'skin') {
        skin = o;
        o.material = makeSkinMaterial(a.coat, this.uniforms);
        o.castShadow = o.receiveShadow = true;
      } else if (o.name === 'iris') {
        o.material = new THREE.MeshStandardMaterial({ map: a.iris, roughness: 0.5, emissiveMap: a.iris, emissive: 0xffffff, emissiveIntensity: 0.22 });
      } else if (o.name === 'cornea') {
        o.material = new THREE.MeshStandardMaterial({ map: a.sclera, transparent: true, roughness: 0.3, depthWrite: false });
        o.renderOrder = 2;
        const gloss = o.clone();
        gloss.name = 'cornea-gloss';
        gloss.material = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.06, envMapIntensity: 0.55, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        gloss.renderOrder = 3;
        o.parent!.add(gloss);
        this.disposables.push(gloss.material as THREE.Material);
      } else {
        o.material = mat.clone();
      }
      this.disposables.push(o.material as THREE.Material);
    }
    this.fur = new THREE.InstancedBufferGeometry();
    this.fur.index = skin.geometry.index;
    for (const [k, attr] of Object.entries(skin.geometry.attributes)) this.fur.setAttribute(k, attr);
    this.fur.instanceCount = 1;
    this.furMesh = new THREE.SkinnedMesh(this.fur, makeFurMaterial(a.coat, this.uniforms));
    this.furMesh.name = 'fur';
    this.furMesh.frustumCulled = false;
    this.furMesh.receiveShadow = true;
    this.furMesh.renderOrder = 1;
    this.furMesh.bind(skin.skeleton, skin.bindMatrix);
    skin.parent!.add(this.furMesh);
    this.disposables.push(this.furMesh.material as THREE.Material);
    this.setQuality(quality);

    this.mixer = new THREE.AnimationMixer(scene);
    for (const [name, clip] of a.clips) {
      const act = this.mixer.clipAction(clip);
      const loop = LOOPING.has(name as ClipName);
      act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      act.clampWhenFinished = !loop;
      this.actions.set(name as ClipName, act);
    }
    this.actions.get('idle')!.play();
    this.mixer.update(0);
  }

  setQuality(quality: Quality) {
    const n = FUR_LAYERS[quality];
    this.fur.instanceCount = n;
    this.uniforms.uLayers.value = n;
  }

  duration(name: ClipName) { return this.actions.get(name)?.getClip().duration ?? 1; }

  /** Cross-fade to a clip. Repeating the current looping clip only adjusts its speed. */
  play(name: ClipName, { fade = 0.28, speed = 1 } = {}) {
    const next = this.actions.get(name);
    if (!next) return;
    next.timeScale = speed;
    if (name === this.current && LOOPING.has(name) && next.isRunning()) return;
    const prev = this.actions.get(this.current);
    next.reset();
    next.enabled = true;
    next.timeScale = speed;
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next && fade > 0) next.crossFadeFrom(prev, fade, false);
    else if (prev && prev !== next) prev.stop();
    this.current = name;
  }

  /** World position between the jaws, where a caught fish hangs. */
  mouth(out: THREE.Vector3) {
    return this.bones.head.localToWorld(out.set(0, -0.043, 0.078));
  }

  update(dt: number) {
    for (const [b, r] of this.rest) b.quaternion.copy(r);
    this.mixer.update(dt);
    for (const n of NECK) { const b = this.bones[n]; let r = this.rest.get(b); if (!r) this.rest.set(b, (r = new THREE.Quaternion())); r.copy(b.quaternion); }
    this.time += dt;
    this.look(dt);
    this.uniforms.uTime.value = this.time;
    this.uniforms.uBreath.value = Math.sin(this.time * 2.4);
    this.uniforms.uWet.value = this.wet;
  }

  private look(dt: number) {
    let ty = 0, tp = 0;
    const head = this.bones.head;
    this.root.updateWorldMatrix(true, true);
    if (this.gaze) {
      m4.copy(this.root.matrixWorld).invert();
      v.copy(this.gaze).applyMatrix4(m4);
      head.getWorldPosition(v2).applyMatrix4(m4);
      v.sub(v2);
      const flat = Math.hypot(v.x, v.z);
      this.root.getWorldQuaternion(qr).invert();
      head.getWorldQuaternion(q).premultiply(qr);
      e.setFromQuaternion(q, 'YXZ');
      ty = THREE.MathUtils.clamp(wrap(Math.atan2(v.x, v.z) - e.y), -1.25, 1.25) * this.gazeStrength;
      tp = THREE.MathUtils.clamp(-Math.atan2(v.y, flat) - e.x, -0.75, 0.75) * this.gazeStrength;
      if (v.z < 0) { const side = THREE.MathUtils.clamp(1 + v.z / Math.max(flat, 0.05), 0, 1); ty *= side; tp *= side; }
    }
    const k = 1 - Math.exp(-dt * 5.5);
    this.yaw += (ty - this.yaw) * k;
    this.pitch += (tp - this.pitch) * k;
    if (Math.abs(this.yaw) + Math.abs(this.pitch) < 1e-3) return;
    this.root.getWorldQuaternion(qr);
    for (const [name, share] of [['neck1', 0.25], ['neck2', 0.25], ['head', 0.5]] as const) {
      const b = this.bones[name];
      // Rotate about the cat's own axes, whatever the clip is doing with the parents.
      b.parent!.getWorldQuaternion(qp).premultiply(q.copy(qr).invert());
      q.setFromEuler(e.set(this.pitch * share, this.yaw * share, 0, 'YXZ'));
      q.premultiply(qp.clone().invert()).multiply(qp);
      b.quaternion.premultiply(q);
      b.updateWorldMatrix(false, true);
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
    this.fur.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
