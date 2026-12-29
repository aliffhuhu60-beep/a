import * as THREE from 'three';
import type { SpeciesId } from '../../types';
import { Progress, geometries, tex } from '../../utils/loader';
import { clamp, range, smooth } from '../../utils/random';
import { FISH_AREA, fishCanBe, groundHeight, OBSTACLES, shore } from '../environment/layout';
import { withSun } from '../environment/sunFx';
import { SPECIES, SPECIES_IDS, type Species } from './species';

export type FishAssets = Record<SpeciesId, { geo: THREE.BufferGeometry; map: THREE.Texture; normal: THREE.Texture }>;
export async function loadFish(p: Progress): Promise<FishAssets> {
  const out = {} as FishAssets;
  await Promise.all(SPECIES_IDS.map((id) => p.track(SPECIES[id].label.toLowerCase(), (async () => {
    const [geo, map, normal] = await Promise.all([geometries(`fish/${id}/${id}.glb`), tex(`fish/${id}/color.webp`, { srgb: true }), tex(`fish/${id}/normal.webp`)]);
    out[id] = { geo: Object.values(geo)[0], map, normal };
  })())));
  return out;
}

type Mode = 'cruise' | 'lured' | 'flee' | 'held' | 'free';
/** One fish on stage. `participantId` is fixed for its whole life. */
export class Fish {
  readonly mesh: THREE.Mesh;
  readonly sp: Species;
  readonly length: number;
  readonly pos = new THREE.Vector3();
  yaw = 0;
  mode: Mode = 'cruise';
  presence = 0;
  leaving = false;
  /** Slack label offset, owned by the label layer. */
  labelLift = 0;
  readonly goal = new THREE.Vector2();
  private speed = 0;
  private bend = 0;
  private phase = Math.random() * 40;
  private burst = Math.random() * 3;
  private depthPref: number;
  private cruise: number;
  private patience = 0;
  private fleeFor = 0;
  private vel = new THREE.Vector3();
  private u = { uPhase: { value: 0 }, uSway: { value: 0 }, uBend: { value: 0 }, uFade: { value: 0 }, uFlap: { value: 0 } };

  constructor(readonly participantId: string, readonly species: SpeciesId, assets: FishAssets) {
    const sp = (this.sp = SPECIES[species]), a = assets[species], u = this.u, tint = range(Math.random, 0.9, 1.06);
    this.length = range(Math.random, ...sp.length);
    this.depthPref = range(Math.random, ...sp.depth);
    this.cruise = range(Math.random, ...sp.speed);
    const m = new THREE.MeshPhysicalMaterial({ map: a.map, normalMap: a.normal, roughness: sp.roughness, metalness: sp.metalness, side: THREE.DoubleSide, alphaTest: 0.12, clearcoat: 0.35, clearcoatRoughness: 0.25, color: new THREE.Color(tint, tint * range(Math.random, 0.95, 1.02), tint * range(Math.random, 0.94, 1.02)) });
    m.alphaToCoverage = true;
    withSun(m, {
      translucent: 0.35, key: `fish-${species}`,
      extra: (s) => {
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPhase, uSway, uBend, uFlap;').replace('#include <begin_vertex>', `#include <begin_vertex>
          float aft = 0.5 - position.z;
          float env = 0.10 + 0.25 * aft + 0.95 * aft * aft;
          float paired = max(abs(position.x) - ${sp.finAt.toFixed(3)}, 0.0) * step(-0.12, position.z);
          transformed.x += (sin(uPhase - aft * ${sp.wave.toFixed(2)}) * uSway * env + uBend * aft * aft) * (1.0 - smoothstep(0.0, 0.08, paired));
          transformed.x += sin(uPhase - aft * ${(sp.wave * 1.5).toFixed(2)} + position.y * 5.0) * uSway * 0.35 * smoothstep(0.25, 0.75, aft) * abs(position.y) * 4.0;
          transformed.y += paired * (sin(uFlap + position.z * 5.0) * ${sp.finFlap.toFixed(2)} - 0.15);
          transformed.z -= paired * 0.25;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFade;').replace('#include <alphatest_fragment>', `
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (uFade < 0.995 && dither > uFade) discard;
          #include <alphatest_fragment>`);
      },
    });
    this.mesh = new THREE.Mesh(a.geo, m);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = `fish:${participantId}`;
    this.spawn();
  }

  private spawn() {
    const [x, z] = randomSpot();
    this.pos.set(x, this.swimY(x, z), z);
    this.yaw = Math.random() * 6.283;
    [this.goal.x, this.goal.y] = randomSpot();
  }
  private swimY(x: number, z: number) {
    const h = this.length * (this.species === 'goldfish' ? 0.44 : 0.24), bed = groundHeight(x, z) + h * 0.8, top = -h * 0.9;
    return bed > top ? (bed + top) / 2 : top + (bed - top) * this.depthPref;
  }

  /** Calls the fish to a point. It swims there on its own and then hovers. */
  lure(x: number, z: number) { this.mode = 'lured'; this.goal.set(x, z); }
  get nearGoal() { return Math.hypot(this.pos.x - this.goal.x, this.pos.z - this.goal.y) < 0.075; }
  flee(x: number, z: number) {
    this.mode = 'flee';
    this.fleeFor = 1.5;
    let best = -1;
    for (let i = 0; i < 24; i++) {
      const [gx, gz] = randomSpot(), d = Math.hypot(gx - x, gz - z) + 0.5 * Math.hypot(gx - this.pos.x, gz - this.pos.z);
      if (d > best && d < 3.4) { best = d; this.goal.set(gx, gz); }
    }
    this.speed = 1.5;
  }
  hold() { this.mode = 'held'; }
  /** Lets go in mid-air: it drops back into the creek and swims off. */
  release(v: THREE.Vector3) { this.mode = 'free'; this.vel.copy(v); }

  update(dt: number, others: readonly Fish[], onSplash: (x: number, z: number, s: number) => void) {
    this.presence = clamp(this.presence + (this.leaving ? -dt * 0.9 : dt * 0.8), 0, 1);
    const u = this.u;
    if (this.mode === 'held') {
      this.phase += dt * (9 + 6 * Math.sin(this.phase * 0.13));
      u.uSway.value += (0.17 - u.uSway.value) * Math.min(1, dt * 8);
      u.uBend.value = 0.24 * Math.sin(this.phase * 0.21);
    } else if (this.mode === 'free') {
      this.vel.y -= 9.8 * dt;
      this.pos.addScaledVector(this.vel, dt);
      this.phase += dt * 20;
      if (this.pos.y < -0.03) { onSplash(this.pos.x, this.pos.z, 0.7); this.mode = 'flee'; this.fleeFor = 1.2; this.speed = 1.0; this.yaw = Math.atan2(this.vel.x, this.vel.z); }
    } else this.swim(dt, others);
    u.uPhase.value = this.phase;
    u.uFlap.value = this.phase * 0.45 + this.length * 90;
    u.uFade.value = smooth(0, 1, this.presence);
    this.mesh.visible = this.presence > 0.01;
    if (this.mode !== 'held') {
      this.mesh.position.copy(this.pos);
      const pitch = this.mode === 'free' ? Math.atan2(-this.vel.y, 1) : 0.05 * Math.sin(this.phase * 0.11);
      this.mesh.rotation.set(pitch, this.yaw, clamp(-this.bend * 0.5, -0.3, 0.3), 'YXZ');
    }
    this.mesh.scale.setScalar(this.length);

  }

  private swim(dt: number, others: readonly Fish[]) {
    const { sp, pos } = this;
    let dx = this.goal.x - pos.x, dz = this.goal.y - pos.z;
    const dist = Math.hypot(dx, dz) || 1e-4;
    this.patience += dt;
    if (this.mode === 'cruise' && (dist < 0.22 || this.patience > 9)) { [this.goal.x, this.goal.y] = randomSpot(pos.x, pos.z); this.patience = 0; }
    if (this.mode === 'flee' && ((this.fleeFor -= dt) < 0 || dist < 0.2)) { this.mode = 'cruise'; this.patience = 0; }
    dx /= dist; dz /= dist;
    const near = this.mode === 'lured' && dist < 0.34;
    for (const o of OBSTACLES) {
      const ox = pos.x - o.x, oz = pos.z - o.z, d = Math.hypot(ox, oz), reach = o.r + this.length * 0.35 + 0.2;
      if (d < reach && !near) { const f = ((reach - d) / 0.2) * 1.5, side = Math.sign(ox * dz - oz * dx) || 1; dx += (ox / d) * f + (-(oz / d) * side) * -f * 0.7; dz += (oz / d) * f + ((ox / d) * side) * -f * 0.7; }
    }
    const e = 0.12, s0 = shore(pos.x, pos.z);
    if (s0 > -0.62) { const gx = shore(pos.x + e, pos.z) - s0, gz = shore(pos.x, pos.z + e) - s0, g = Math.hypot(gx, gz) || 1, f = (s0 + 0.62) * 5; dx -= (gx / g) * f; dz -= (gz / g) * f; }
    if (pos.z < FISH_AREA.z0) dz += (FISH_AREA.z0 - pos.z) * 5;
    if (pos.z > FISH_AREA.z1) dz -= (pos.z - FISH_AREA.z1) * 5;
    if (this.mode !== 'lured') for (const o of others) {
      if (o === this || o.mode === 'held') continue;
      const ox = pos.x - o.pos.x, oz = pos.z - o.pos.z, d = Math.hypot(ox, oz), r = (this.length + o.length) * 0.85;
      if (d < r && d > 1e-4) { dx += (ox / d) * (1 - d / r) * 1.3; dz += (oz / d) * (1 - d / r) * 1.3; }
    }
    let target = this.cruise;
    this.burst -= dt;
    if (this.burst < 0) this.burst = range(Math.random, 1.2, 3.8);
    target *= 1 + sp.burst * (this.burst < 0.45 ? 2.2 : -0.45);
    if (this.mode === 'lured') target = near ? Math.min(0.25, dist * 1.1) : Math.max(0.42, dist * 0.45);
    if (this.mode === 'flee') target = 1.35 * smooth(0, 1.2, this.fleeFor) + 0.25;
    this.speed += (target - this.speed) * Math.min(1, dt * (this.mode === 'flee' ? 5 : 2.2));
    let turn = Math.atan2(dx, dz) - this.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const maxTurn = sp.turn * (this.mode === 'flee' ? 5 : this.mode === 'lured' ? 2.2 : 1), hover = near && dist < 0.07, rate = hover ? 0 : clamp(turn * 2.4, -maxTurn, maxTurn);
    this.yaw += rate * dt;
    this.bend += (clamp(rate * 0.22, -0.55, 0.55) - this.bend) * Math.min(1, dt * 5);
    const align = Math.max(0.25, Math.cos(turn));
    pos.x += Math.sin(this.yaw) * this.speed * align * dt;
    pos.z += Math.cos(this.yaw) * this.speed * align * dt;
    if (near) { pos.x += (this.goal.x - pos.x) * Math.min(1, dt * 1.4); pos.z += (this.goal.y - pos.z) * Math.min(1, dt * 1.4); }
    const y = near ? Math.max(this.swimY(pos.x, pos.z), -this.length * 0.2 - 0.02) : this.swimY(pos.x, pos.z);
    pos.y += (y - pos.y) * Math.min(1, dt * 1.6);
    const beats = sp.idleBeat + this.speed * sp.beat;
    this.phase += dt * beats * 6.283 * 0.5;
    this.u.uSway.value = sp.sway * (0.55 + Math.min(1.1, this.speed * 2.6));
    this.u.uBend.value = -this.bend;
  }

  dispose() { this.mesh.removeFromParent(); (this.mesh.material as THREE.Material).dispose(); }
}

function randomSpot(nearX?: number, nearZ?: number): [number, number] {
  for (let i = 0; i < 80; i++) {
    const x = range(Math.random, -2.4, 2.4), z = range(Math.random, FISH_AREA.z0, FISH_AREA.z1);
    if (fishCanBe(x, z, 0.16) && (nearX === undefined || i > 40 || Math.hypot(x - nearX, z - nearZ!) < 1.9)) return [x, z];
  }
  return [0, -0.9];
}

export class FishSchool {
  readonly group = new THREE.Group();
  readonly fish = new Map<string, Fish>();
  onSplash: (x: number, z: number, strength: number) => void = () => {};
  constructor(private readonly assets: FishAssets) {}

  /** Makes the stage match a list of participants. Species is remembered by the caller and is random. */
  sync(want: readonly { participantId: string; species: SpeciesId }[]) {
    const ids = new Set(want.map((w) => w.participantId));
    for (const [id, f] of this.fish) if (!ids.has(id) && f.mode !== 'held' && f.mode !== 'free') f.leaving = true;
    for (const w of want) {
      const f = this.fish.get(w.participantId);
      if (f) { f.leaving = false; continue; }
      const n = new Fish(w.participantId, w.species, this.assets);
      this.fish.set(w.participantId, n);
      this.group.add(n.mesh);
    }
  }
  get(participantId: string) { return this.fish.get(participantId); }
  update(dt: number) {
    const all = [...this.fish.values()];
    for (const f of all) {
      f.update(dt, all, this.onSplash);
      if (f.leaving && f.presence <= 0) { f.dispose(); this.fish.delete(f.participantId); }
    }
  }
  clear() { for (const f of this.fish.values()) f.dispose(); this.fish.clear(); }
}

