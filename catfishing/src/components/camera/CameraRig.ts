import * as THREE from 'three';
import { clamp } from '../../utils/random';
import { minCameraHeight, shore } from '../environment/layout';

export type Shot = 'menu' | 'portrait' | 'establish' | 'follow' | 'face' | 'fish' | 'low' | 'side' | 'splash' | 'recover' | 'reveal' | 'rest';
/** What the camera may look at. Kept current by the world; the rig never decides anything about the game. */
export interface Subject { cat: THREE.Vector3; head: THREE.Vector3; yaw: number; focus: THREE.Vector3 | null; standing(x: number, z: number): number }
/** Share of the screen taken by a panel, so the subject can be framed beside it. x > 0: panel on the right. y > 0: panel at the bottom. */
export interface Inset { x: number; y: number }

const SMOOTH: Record<Shot, number> = { menu: 1.6, portrait: 0.9, establish: 1.5, follow: 0.85, face: 0.8, fish: 0.75, low: 0.75, side: 0.42, splash: 0.4, recover: 0.8, reveal: 0.85, rest: 1.3 };
const FOV: Record<Shot, number> = { menu: 40, portrait: 30, establish: 42, follow: 38, face: 27, fish: 32, low: 34, side: 38, splash: 34, recover: 36, reveal: 30, rest: 40 };
const SWING: readonly Shot[] = ['fish', 'low', 'side', 'splash', 'recover'];
const WIDE: readonly Shot[] = ['menu', 'establish', 'rest'];
const want = new THREE.Vector3(), aim = new THREE.Vector3(), right = new THREE.Vector3(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3(), mid = new THREE.Vector3();

/** Critically damped follow: eased, no overshoot, no shake. */
function damp(cur: THREE.Vector3, target: THREE.Vector3, vel: THREE.Vector3, time: number, dt: number) {
  const w = 2 / time, x = w * dt, k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  for (const a of ['x', 'y', 'z'] as const) {
    const c = cur[a] - target[a], t = (vel[a] + w * c) * dt;
    vel[a] = (vel[a] - w * t) * k;
    cur[a] = target[a] + (c + t) * k;
  }
}

export class CameraRig {
  shot: Shot = 'menu';
  /** Reduced motion: keep to slow, wide framing. */
  calm = false;
  inset: Inset = { x: 0, y: 0 };
  private side = 1;
  private swing = 0;
  private age = 0;
  private time = 0;
  private pos = new THREE.Vector3(0.6, 1.25, 5.6);
  private look = new THREE.Vector3(0, 0.2, -0.6);
  private vp = new THREE.Vector3();
  private vl = new THREE.Vector3();
  private fov = 40;
  private shift = new THREE.Vector2();
  private last: Subject | null = null;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  to(shot: Shot) {
    if (this.calm && !['menu', 'portrait', 'establish', 'reveal', 'rest'].includes(shot)) shot = 'follow';
    if (shot === this.shot) return;
    this.shot = shot;
    this.age = 0;
    if (this.last) this.chooseSide(this.last);
  }
  /** Picks the flank and angle with open water, the low sun behind the cat and no stone in the way. */
  private chooseSide(s: Subject) {
    let best = -Infinity;
    const f = s.focus ?? s.cat, mx = (s.cat.x + f.x) / 2, mz = (s.cat.z + f.z) / 2, swings = SWING.includes(this.shot) ? [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9] : [0];
    for (const side of [1, -1]) for (const swing of swings) {
      const a = s.yaw + swing + (side * Math.PI) / 2, x = mx + Math.sin(a) * 1.3, z = mz + Math.cos(a) * 1.3;
      tmp.set(x, Math.max(0.34, s.standing(x, z) + 0.14), z);
      const hidden = this.blocked(tmp, mid.copy(s.cat).setY(s.cat.y + 0.1), s) + (s.focus ? this.blocked(tmp, mid.copy(s.focus).setY(0.02), s) : 0);
      const score = Math.cos(a) * 0.8 - Math.max(0, shore(x, z) + 0.3) * 2 - Math.max(0, Math.abs(x) - 1.9) - Math.min(1.5, hidden) * 3 - (tmp.y - 0.34) * 1.5 - Math.abs(swing) * 0.25 + (side === this.side ? 0.12 : 0);
      if (score > best) { best = score; this.side = side; this.swing = swing; }
    }
  }

  private frame(s: Subject) {
    const { side } = this, t = this.age, a = s.yaw + (SWING.includes(this.shot) ? this.swing : 0);
    fwd.set(Math.sin(a), 0, Math.cos(a));
    right.set(fwd.z, 0, -fwd.x).multiplyScalar(side);
    const f = s.focus ?? tmp.copy(s.cat).addScaledVector(fwd, 0.6);
    switch (this.shot) {
      case 'menu':
        want.set(0.35 + 0.75 * Math.sin(this.time * 0.055), 0.98 + 0.1 * Math.sin(this.time * 0.08), 4.35 + 0.3 * Math.cos(this.time * 0.05));
        aim.set(0.05 + 0.15 * Math.sin(this.time * 0.045), 0.32, -0.9);
        break;
      case 'portrait':
        want.copy(s.head).addScaledVector(fwd, 1.18).addScaledVector(right, 0.28 + 0.08 * Math.sin(this.time * 0.2)).setY(s.cat.y + 0.3);
        aim.copy(s.head).setY(s.cat.y + 0.17);
        break;
      case 'establish':
        want.set(0.9 - 0.5 * Math.min(1, t * 0.25), 1.5 - 0.3 * Math.min(1, t * 0.25), 5.2 - 0.9 * Math.min(1, t * 0.25));
        aim.set(s.cat.x * 0.35, 0.15, -0.3);
        break;
      case 'rest':
        want.set(s.cat.x * 0.45 + 0.25 * Math.sin(this.time * 0.07), 0.82, s.cat.z + 2.75);
        aim.set(s.cat.x * 0.75, 0.16, s.cat.z - 0.35);
        break;
      case 'follow':
        // Behind the shoulder, but always leaning to the lit, open side of the creek.
        want.copy(s.cat).addScaledVector(fwd, -0.72).addScaledVector(right, 0.82);
        want.z = Math.max(want.z, s.cat.z + 0.85);
        if (this.calm) want.set((s.cat.x + f.x) / 2, 0, Math.max(s.cat.z, f.z) + 1.9);
        want.y = s.cat.y + (this.calm ? 0.75 : 0.52);
        aim.copy(s.cat).lerp(f, 0.42);
        aim.y = Math.max(aim.y, -0.02) + 0.12;
        break;
      case 'face':
        want.copy(s.head).addScaledVector(fwd, 0.6 - 0.05 * Math.min(1, t * 0.4)).addScaledVector(right, 0.3);
        want.y = s.head.y + 0.035;
        aim.copy(s.head).addScaledVector(fwd, 0.02);
        aim.y -= 0.02;
        break;
      case 'fish':
        want.copy(f).addScaledVector(fwd, 0.42).addScaledVector(right, 0.5);
        want.y = 0.62;
        aim.copy(f).lerp(s.cat, 0.1).setY(-0.04);
        break;
      case 'low':
        want.copy(f).addScaledVector(fwd, 0.32).addScaledVector(right, 0.72);
        want.y = 0.17;
        aim.copy(s.head).lerp(f, 0.3);
        break;
      case 'side':
        want.copy(s.cat).lerp(f, 0.55).addScaledVector(right, 1.42);
        want.y = 0.36;
        aim.copy(s.cat).lerp(f, 0.4);
        aim.y = Math.max(0.02, s.cat.y * 0.6) + 0.12;
        break;
      case 'splash':
        want.copy(f).addScaledVector(right, 0.95).addScaledVector(fwd, 0.3);
        want.y = 0.27;
        aim.copy(s.head).lerp(f, 0.4);
        aim.y = Math.max(aim.y, 0.05);
        break;
      case 'recover':
        want.copy(s.cat).addScaledVector(right, 1.15).addScaledVector(fwd, 0.55);
        want.y = Math.max(0.3, s.cat.y + 0.3);
        aim.copy(s.cat).setY(Math.max(0, s.cat.y) + 0.11);
        break;
      case 'reveal':
        want.copy(s.head).addScaledVector(fwd, 0.86 + 0.05 * Math.sin(this.time * 0.3)).addScaledVector(right, 0.34);
        want.y = s.cat.y + 0.24;
        aim.copy(s.head).setY(s.cat.y + 0.185);
        break;
    }
  }

  /** Lifts the camera over stones and banks instead of letting it cut through them. */
  private clearance(p: THREE.Vector3, s: Subject) {
    let h = minCameraHeight(p.x, p.z);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; h = Math.max(h, s.standing(p.x + Math.cos(a) * 0.16, p.z + Math.sin(a) * 0.16) + 0.12); }
    if (p.y < h) p.y = h;
  }

  /** How far `from` must rise so that no stone stands between it and `to`. */
  private blocked(from: THREE.Vector3, to: THREE.Vector3, s: Subject) {
    let rise = 0;
    for (let i = 1; i < 12; i++) {
      const t = i / 12, x = from.x + (to.x - from.x) * t, z = from.z + (to.z - from.z) * t;
      if (Math.hypot(x - s.cat.x, z - s.cat.z) < 0.3) continue;
      const over = s.standing(x, z) + 0.06 - (from.y + (to.y - from.y) * t);
      if (over > 0) rise = Math.max(rise, over / (1 - t));
    }
    return rise;
  }

  update(dt: number, s: Subject, aspect: number, snap = false) {
    if (!this.last) { this.last = s; this.chooseSide(s); }
    this.last = s;
    this.age += dt;
    this.time += dt;
    this.frame(s);
    this.clearance(want, s);
    if (!WIDE.includes(this.shot)) want.y += Math.min(this.shot === 'follow' ? 0.35 : 0.7, Math.max(this.blocked(want, tmp.copy(s.cat).setY(s.cat.y + 0.12), s), s.focus ? this.blocked(want, s.focus, s) * 0.7 : 0));
    const time = SMOOTH[this.shot] * (this.calm ? 1.8 : 1);
    if (snap) { this.pos.copy(want); this.look.copy(aim); this.vp.set(0, 0, 0); this.vl.set(0, 0, 0); }
    else { damp(this.pos, want, this.vp, time, dt); damp(this.look, aim, this.vl, time * 0.8, dt); }
    this.clearance(this.pos, s);
    // Narrow screens see the same width of creek, up to a comfortable limit.
    const narrow = clamp(1.35 / aspect, 1, 2.1), base = THREE.MathUtils.degToRad(FOV[this.shot]);
    const fov = Math.min(74, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(base / 2) * narrow ** 0.8)));
    const k = snap ? 1 : 1 - Math.exp(-dt * 2.2);
    this.fov += (fov - this.fov) * k;
    this.shift.x += (this.inset.x - this.shift.x) * k;
    this.shift.y += (this.inset.y - this.shift.y) * k;
    const c = this.camera;
    c.position.copy(this.pos);
    c.lookAt(this.look);
    c.fov = this.fov;
    c.aspect = aspect;
    // Slides the picture (not the camera), so perspective stays natural beside a panel.
    c.setViewOffset(1000 * aspect, 1000, (this.shift.x / 2) * 1000 * aspect, (this.shift.y / 2) * 1000, 1000 * aspect, 1000);
  }
}
