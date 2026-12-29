import * as THREE from 'three';
import { withSun } from './sunFx';

const MAX = 320;
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), s = new THREE.Vector3(), p = new THREE.Vector3();

/** Water droplets. Purely visual; each lands with a tiny ripple. */
export class Splash {
  readonly mesh: THREE.InstancedMesh;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private next = 0;
  private ripples = 0;
  budget = 1;
  constructor(private readonly ripple: (x: number, z: number, s: number) => void) {
    const mat = withSun(new THREE.MeshStandardMaterial({ color: 0xdfeae6, roughness: 0.08, transparent: true, opacity: 0.72, envMapIntensity: 2.2, depthWrite: false }), { translucent: 0.9, key: 'drop' });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
  }
  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = 1.6;
    this.size[i] = size;
  }
  /** A crown of droplets thrown up from the surface, optionally carried along a direction. */
  burst(x: number, z: number, strength: number, dx = 0, dz = 0) {
    const n = Math.round(70 * strength * this.budget);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, r = 0.05 + Math.random() * 0.07 * (1 + strength), out = (0.25 + Math.random() * 0.75) * strength ** 0.5;
      this.emit(x + Math.cos(a) * r, 0.01, z + Math.sin(a) * r, Math.cos(a) * out + dx * Math.random(), (0.7 + Math.random() ** 2 * 2.2) * strength ** 0.6, Math.sin(a) * out + dz * Math.random(), 0.0022 + Math.random() ** 3 * 0.0085);
    }
    this.ripple(x, z, Math.min(1.5, strength * 1.2));
  }
  /** Drops flung from a point, used for the shake and for a dripping coat. */
  spray(at: THREE.Vector3, count: number, speed: number) {
    for (let i = 0; i < count * this.budget; i++) {
      const a = Math.random() * 6.283, u = Math.random();
      this.emit(at.x + Math.cos(a) * 0.05, at.y + (Math.random() - 0.3) * 0.09, at.z + Math.sin(a) * 0.05, Math.cos(a) * speed * (0.4 + u), speed * (Math.random() * 1.1 - 0.15), Math.sin(a) * speed * (0.4 + u), 0.0013 + Math.random() ** 3 * 0.0028);
    }
  }
  update(dt: number, floor: (x: number, z: number) => number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      const k = i * 3;
      this.life[i] -= dt;
      this.vel[k + 1] -= 9.8 * dt;
      for (let c = 0; c < 3; c++) this.pos[k + c] += this.vel[k + c] * dt;
      const x = this.pos[k], y = this.pos[k + 1], z = this.pos[k + 2];
      if (y < 0 || (y < 0.3 && y < floor(x, z))) {
        this.life[i] = 0;
        if (y <= 0 && dt > 0 && ++this.ripples % 14 === 0) this.ripple(x, z, 0.22);
      }
      if (this.life[i] <= 0) { this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); continue; }
      dir.set(this.vel[k], this.vel[k + 1], this.vel[k + 2]);
      const v = dir.length();
      q.setFromUnitVectors(up, dir.divideScalar(v || 1));
      this.mesh.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.set(this.size[i], this.size[i] * (1 + v * 0.55), this.size[i])));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
