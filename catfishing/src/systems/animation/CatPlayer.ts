import * as THREE from 'three';
import type { CatActor } from '../../components/characters/CatActor';
import { GAIT_SPEED } from '../../components/characters/CatActor';
import { CATS } from '../../components/characters/catalog';
import { clamp, lerp, smooth } from '../../utils/random';
import type { ClipName } from '../../types';
import { easeInOut, turnBetween, tween, type Seq } from './timeline';

export type SoundCue = 'step' | 'hop' | 'splash' | 'plop' | 'meow' | 'purr' | 'shake' | 'miss' | 'catch' | 'reveal' | 'paddle';
export interface World {
  standing(x: number, z: number): number;
  splash(x: number, z: number, strength: number, dx?: number, dz?: number): void;
  ripple(x: number, z: number, strength: number): void;
  spray(at: THREE.Vector3, count: number, speed: number): void;
  sound(cue: SoundCue, strength?: number): void;
}
const v = new THREE.Vector3();

/** Moves a CatActor through the creek: walking, hopping, wading and swimming with feet on real surfaces. */
export class CatPlayer {
  readonly pos = new THREE.Vector3();
  yaw = 0;
  /** Set while a sequence moves the body itself (in the air or afloat). */
  private airborne = false;
  private pitch = 0;
  private stepAt = 0;
  private drip = 0;
  /** Playback rate for the current pace and personality. */
  rate = 1;

  constructor(readonly actor: CatActor, private readonly world: World) {}
  get profile() { return CATS[this.actor.id]; }

  place(x: number, z: number, yaw: number) {
    this.yaw = yaw;
    this.pos.set(x, this.floor(x, z), z);
    this.apply();
  }
  private floor(x: number, z: number) {
    // Mean of the front and back paws, so the cat neither floats nor sinks on uneven stone.
    const dx = Math.sin(this.yaw) * 0.1, dz = Math.cos(this.yaw) * 0.1, a = this.world.standing(x + dx, z + dz), b = this.world.standing(x - dx, z - dz), c = this.world.standing(x, z);
    const f = Math.abs(a - c) < 0.09 ? a : c, r = Math.abs(b - c) < 0.09 ? b : c;
    this.pitch = lerp(this.pitch, clamp(-Math.atan2(f - r, 0.2), -0.3, 0.3), 0.2);
    return (f + r) / 2;
  }
  private apply() {
    this.actor.root.position.copy(this.pos);
    this.actor.root.rotation.set(this.airborne ? 0 : this.pitch, this.yaw, 0, 'YXZ');
  }
  play(clip: ClipName, fade = 0.28, speed = 1) { this.actor.play(clip, { fade, speed: speed * this.rate }); }
  seconds(clip: ClipName, speed = 1) { return this.actor.duration(clip) / (speed * this.rate); }
  inWater() { return this.world.standing(this.pos.x, this.pos.z) < -0.05 && this.pos.y < 0.02; }

  update(dt: number) {
    if (!this.airborne) this.pos.y += (this.floor(this.pos.x, this.pos.z) - this.pos.y) * Math.min(1, dt * 14);
    this.apply();
    this.actor.update(dt);
    if (this.inWater()) this.actor.wet = Math.min(1, this.actor.wet + dt * 1.6);
    else if (this.actor.wet > 0) {
      this.actor.wet = Math.max(0, this.actor.wet - dt * 0.03);
      this.drip += dt * this.actor.wet * 9;
      if (this.drip > 1) { this.drip = 0; this.world.spray(v.copy(this.pos).setY(this.pos.y + 0.1), 1, 0.12); }
    }
  }

  *turnTo(yaw: number): Seq {
    const from = this.yaw, d = turnBetween(from, yaw);
    if (Math.abs(d) < 0.12) { yield* tween(0.15, (k) => { this.yaw = from + d * easeInOut(k); }); return; }
    this.play('walk', 0.2, 0.85);
    yield* tween((0.25 + Math.abs(d) * 0.34) / this.rate, (k, dt) => { this.yaw = from + d * easeInOut(k); this.footfalls(dt, 0.4); });
  }
  private footfalls(dt: number, speed: number) {
    this.stepAt += dt * (speed / 0.12);
    if (this.stepAt < 1) return;
    this.stepAt = 0;
    if (this.inWater()) this.world.ripple(this.pos.x, this.pos.z, 0.3);
    this.world.sound('step', 0.5);
  }
  /** Walks (or stalks) straight to a point at the speed the paws are animated for. */
  *walkTo(x: number, z: number, gait: 'walk' | 'stalk' | 'run' = 'walk'): Seq {
    const sx = this.pos.x, sz = this.pos.z, dist = Math.hypot(x - sx, z - sz);
    if (dist < 0.02) return;
    const speed = GAIT_SPEED[gait]! * this.profile.scale * this.rate;
    this.play(gait, 0.2);
    yield* tween(Math.max(0.2, dist / speed), (k, dt) => { this.pos.x = lerp(sx, x, k); this.pos.z = lerp(sz, z, k); this.footfalls(dt, speed); });
  }
  /** An arc whose take-off and landing match the clip. Splashes if it ends in the water. */
  *leap(x: number, z: number, clip: 'jump' | 'pounce' = 'jump', onLand?: () => void): Seq {
    const [off, land] = clip === 'jump' ? [0.3, 0.82] : [0.24, 0.79], T = this.seconds(clip), from = this.pos.clone(), yaw0 = this.yaw;
    const dist = Math.hypot(x - from.x, z - from.z), aim = dist > 0.05 ? yaw0 + turnBetween(yaw0, Math.atan2(x - from.x, z - from.z)) : yaw0;
    const y1 = this.world.standing(x, z), wetStart = this.inWater(), lift = 0.05 + dist * 0.17 + Math.max(0, y1 - from.y) * 0.45;
    let landed = false, left = false;
    this.play(clip, 0.14);
    yield* tween(T, (k) => {
      this.yaw = yaw0 + (aim - yaw0) * smooth(0, off, k);
      if (k < off) return;
      if (!left) { left = true; this.airborne = true; this.world.sound('hop'); if (wetStart) this.world.splash(from.x, from.z, 0.45); }
      const f = clamp((k - off) / (land - off), 0, 1);
      this.pos.set(lerp(from.x, x, f), lerp(from.y, y1, f) + 4 * lift * f * (1 - f), lerp(from.z, z, f));
      if (f >= 1 && !landed) {
        landed = true;
        this.airborne = false;
        if (y1 < -0.05) { const s = clip === 'pounce' ? 1.15 : 0.75; this.world.splash(x + Math.sin(aim) * 0.12, z + Math.cos(aim) * 0.12, s, Math.sin(aim) * 0.8, Math.cos(aim) * 0.8); this.world.sound('splash', s); this.actor.wet = Math.max(this.actor.wet, 0.55); } else this.world.sound('step', 1);
        onLand?.();
      }
    });
    this.airborne = false;
  }
  /** Slips off the stone, dog-paddles, climbs out and shakes. Always harmless. */
  *dip(outX: number, outZ: number, backX: number, backZ: number, onShake: () => void): Seq {
    const from = this.pos.clone(), T = this.seconds('fall'), float = -0.155 * this.profile.scale;
    let hit = false;
    this.play('fall', 0.15);
    yield* tween(T, (k) => {
      const f = smooth(0.34, 0.72, k);
      this.airborne = k > 0.3;
      this.pos.set(lerp(from.x, outX, f), lerp(from.y, float, f) + 0.05 * Math.sin(Math.PI * f), lerp(from.z, outZ, f));
      if (k > 0.66 && !hit) { hit = true; this.world.splash(outX, outZ, 1.5); this.world.sound('splash', 1.4); this.actor.wet = 1; }
    });
    // Paddle round to face the stone again and swim up to it.
    this.play('swim', 0.3);
    const yaw0 = this.yaw, home = Math.atan2(backX - outX, backZ - outZ), d = turnBetween(yaw0, home), reach = Math.hypot(backX - outX, backZ - outZ) - 0.34;
    let beat = 0;
    const paddle = (dt: number) => { beat += dt; if (beat > 0.4) { beat = 0; this.world.ripple(this.pos.x, this.pos.z, 0.55); this.world.sound('paddle', 0.6); } this.pos.y = float + 0.008 * Math.sin(this.pos.x * 9 + beat * 7); };
    yield* tween((0.5 + Math.abs(d) * 0.42) / this.rate, (k, dt) => { this.yaw = yaw0 + d * easeInOut(k); this.pos.x += Math.sin(this.yaw) * 0.1 * dt; this.pos.z += Math.cos(this.yaw) * 0.1 * dt; paddle(dt); });
    const sx = this.pos.x, sz = this.pos.z, face = Math.atan2(backX - sx, backZ - sz), y1 = this.yaw, dy = turnBetween(y1, face), tx = backX - Math.sin(face) * 0.4, tz = backZ - Math.cos(face) * 0.4;
    if (reach > 0) yield* tween(Math.max(0.35, Math.hypot(tx - sx, tz - sz) / 0.42), (k, dt) => { this.yaw = y1 + dy * smooth(0, 0.6, k); this.pos.x = lerp(sx, tx, k); this.pos.z = lerp(sz, tz, k); paddle(dt); });
    const cx = this.pos.x, cy = this.pos.y, cz = this.pos.z, top = this.world.standing(backX, backZ);
    this.play('climb', 0.2);
    this.world.sound('plop', 0.8);
    yield* tween(this.seconds('climb'), (k) => { const u = smooth(0.12, 0.62, k), w = smooth(0.2, 0.92, k); this.pos.set(lerp(cx, backX, w), lerp(cy, top, u), lerp(cz, backZ, w)); });
    this.airborne = false;
    yield* this.shake(onShake);
  }
  *shake(onShake?: () => void): Seq {
    this.play('shake', 0.2);
    let said = false;
    yield* tween(this.seconds('shake'), (k, dt) => {
      if (k < 0.15 || k > 0.8) return;
      if (!said) { said = true; this.world.sound('shake'); onShake?.(); }
      const w = this.actor.wet;
      if (Math.random() < dt * 60) this.world.spray(v.copy(this.pos).add(new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(0.14 - 0.28 * k)).setY(this.pos.y + 0.2), 3 * w + 0.4, 1.0);
      this.actor.wet = Math.max(0.06, w - dt * 0.9);
    });
  }
  look(at: THREE.Vector3 | null, strength = 1) { this.actor.gaze = at; this.actor.gazeStrength = strength; }
}
