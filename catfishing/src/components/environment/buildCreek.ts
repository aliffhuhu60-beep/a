import * as THREE from 'three';
import { clamp, fbm2, noise2, range, seeded, smooth } from '../../utils/random';
import type { Quality } from '../../types';
import type { CreekAssets } from './assets';
import { creekX, FALL_Z, groundHeight, halfWidth, OBSTACLES, PERCHES, ROCKS, shore, UPPER_WATER } from './layout';
import { fx, withSun } from './sunFx';

/** Things that are never seen through the water skip the refraction pass. */
export const DRY_LAYER = 1;
const DENSITY: Record<Quality, number> = { low: 0.42, medium: 0.75, high: 1 };

function terrain(a: CreekAssets) {
  const nx = 190, nz = 210;
  const xs = Array.from({ length: nx }, (_, i) => { const t = (i / (nx - 1)) * 2 - 1; return 12 * Math.sign(t) * (0.3 * Math.abs(t) + 0.7 * Math.abs(t) ** 2.6); });
  const zs = Array.from({ length: nz }, (_, i) => { const t = (i / (nz - 1)) * 2 - 1; return 12 * Math.sign(t) * (0.45 * Math.abs(t) + 0.55 * Math.abs(t) ** 2.6); });
  const pos = new Float32Array(nx * nz * 3), mix = new Float32Array(nx * nz * 3), idx: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = (j * nx + i) * 3, x = xs[i], z = zs[j], d = shore(x, z), y = groundHeight(x, z), n = fbm2(x * 1.3 + 40, z * 1.3, 3);
      pos.set([x, y, z], k);
      const wet = 1 - smooth(-0.1, 0.3, d + (n - 0.5) * 0.6), forest = smooth(0.25, 1.1, d + (n - 0.5) * 1.2);
      mix.set([wet, Math.max(0, 1 - wet - forest), forest], k);
      if (i < nx - 1 && j < nz - 1) { const p = j * nx + i; idx.push(p, p + nx, p + 1, p + 1, p + nx, p + nx + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aMix', new THREE.BufferAttribute(mix, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = withSun(new THREE.MeshStandardMaterial({ roughness: 0.95 }), {
    wet: true, key: 'terrain',
    extra: (s) => {
      Object.assign(s.uniforms, {
        tA: { value: a.ground.pebbles.map }, tB: { value: a.ground.mud.map }, tC: { value: a.ground.forest.map },
        nA: { value: a.ground.pebbles.normal }, nB: { value: a.ground.mud.normal }, nC: { value: a.ground.forest.normal },
        tD: { value: a.ground.rock.map }, nD: { value: a.ground.rock.normal },
      });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMix; varying vec3 vMix; varying vec2 vGround; varying vec3 vFace; varying float vHigh;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix = aMix; vGround = position.xz; vFace = normal; vHigh = position.y;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vMix; varying vec2 vGround; varying vec3 vFace; varying float vHigh;
          uniform sampler2D tA, tB, tC, nA, nB, nC, tD, nD;`)
        .replace('#include <map_fragment>', `
          vec2 g1 = vGround * 0.62, g2 = mat2(0.8, 0.6, -0.6, 0.8) * vGround * 0.41 + 0.3;
          float blotch = texture2D(uNoise, vGround * 0.11).r;
          float alt = smoothstep(0.42, 0.58, texture2D(uNoise, vGround * 0.23 + 0.5).r);
          vec3 A = mix(texture2D(tA, g1).rgb, texture2D(tA, g2).rgb, alt);
          vec3 B = mix(texture2D(tB, g1 * 1.1).rgb, texture2D(tB, g2).rgb, alt);
          vec3 C = mix(texture2D(tC, g1 * 0.8).rgb, texture2D(tC, g2 * 1.2).rgb, alt);
          // Height-aware blend: stones poke through mud, moss creeps in patches.
          vec3 w = vMix * (0.35 + vec3(dot(A, vec3(0.5)), dot(B, vec3(0.6)), dot(C, vec3(0.7))));
          w = pow(max(w, vec3(0.0)), vec3(2.2)); w /= w.x + w.y + w.z + 1e-4;
          float grit = dot(C, vec3(0.45));
          vec3 moss = mix(vec3(0.030, 0.048, 0.010), vec3(0.115, 0.135, 0.030), smoothstep(0.10, 0.42, grit)) * (0.7 + 0.6 * alt);
          C = mix(C * vec3(0.50, 0.46, 0.34), moss, smoothstep(0.34, 0.54, blotch) * 0.92);
          A *= vec3(1.0, 0.83, 0.58); B *= vec3(0.62, 0.52, 0.40);
          diffuseColor.rgb = A * w.x + B * w.y + C * w.z;
          float steep = smoothstep(0.42, 0.68, 1.0 - abs(normalize(vFace).y) + (blotch - 0.5) * 0.35);
          vec2 fz = vec2(vGround.x, vHigh) * 0.55, fx2 = vec2(vGround.y, vHigh) * 0.55; float sideways = step(abs(vFace.z), abs(vFace.x)); vec2 fc = mix(fz, fx2, sideways);
          vec3 cliff = texture2D(tD, fc).rgb * vec3(0.60, 0.56, 0.44) * mix(1.0, 0.6, (1.0 - smoothstep(0.35, 0.5, blotch)));
          diffuseColor.rgb = mix(diffuseColor.rgb, cliff, steep);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 nt = (mix(texture2D(nA, g1).xyz, texture2D(nA, g2).xyz, alt) * w.x + mix(texture2D(nB, g1 * 1.1).xyz, texture2D(nB, g2).xyz, alt) * w.y + mix(texture2D(nC, g1 * 0.8).xyz, texture2D(nC, g2 * 1.2).xyz, alt) * w.z) * 2.0 - 1.0;
          nt = mix(nt, texture2D(nD, fc).xyz * 2.0 - 1.0, steep);
          normal = normalize(normal + mat3(viewMatrix) * vec3(nt.x, 0.0, -nt.y) * 1.1);`);
    },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = 'terrain';
  return mesh;
}

export interface PerchSurface { height(x: number, z: number): number | null }
/** Rasterises each stepping stone into a small height grid so paws rest on the real surface. */
function surfaceOf(mesh: THREE.Mesh): PerchSurface {
  mesh.updateMatrixWorld(true);
  const pos = mesh.geometry.attributes.position, idx = mesh.geometry.index!, box = new THREE.Box3().setFromObject(mesh);
  const N = 56, sx = (box.max.x - box.min.x) / N, sz = (box.max.z - box.min.z) / N, grid = new Float32Array(N * N).fill(-9);
  const p = [0, 1, 2].map(() => new THREE.Vector3());
  for (let i = 0; i < idx.count; i += 3) {
    p.forEach((v, k) => v.fromBufferAttribute(pos, idx.getX(i + k)).applyMatrix4(mesh.matrixWorld));
    const [A, B, C] = p, det = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z);
    if (Math.abs(det) < 1e-9) continue;
    const i0 = Math.floor((Math.min(A.x, B.x, C.x) - box.min.x) / sx), i1 = Math.ceil((Math.max(A.x, B.x, C.x) - box.min.x) / sx);
    const j0 = Math.floor((Math.min(A.z, B.z, C.z) - box.min.z) / sz), j1 = Math.ceil((Math.max(A.z, B.z, C.z) - box.min.z) / sz);
    for (let j = Math.max(0, j0); j < Math.min(N, j1); j++) {
      for (let k = Math.max(0, i0); k < Math.min(N, i1); k++) {
        const x = box.min.x + (k + 0.5) * sx, z = box.min.z + (j + 0.5) * sz;
        const u = ((B.z - C.z) * (x - C.x) + (C.x - B.x) * (z - C.z)) / det, v = ((C.z - A.z) * (x - C.x) + (A.x - C.x) * (z - C.z)) / det;
        if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
        const y = u * A.y + v * B.y + (1 - u - v) * C.y;
        if (y > grid[j * N + k]) grid[j * N + k] = y;
      }
    }
  }
  const at = (i: number, j: number) => grid[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
  return {
    height(x, z) {
      const u = (x - box.min.x) / sx - 0.5, v = (z - box.min.z) / sz - 0.5;
      if (u < -0.5 || v < -0.5 || u > N - 0.5 || v > N - 0.5) return null;
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      const c = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
      if (Math.min(...c) < -5) return Math.max(...c) < -5 ? null : Math.max(...c);
      return (c[0] * (1 - a) + c[1] * a) * (1 - b) + (c[2] * (1 - a) + c[3] * a) * b;
    },
  };
}

function trunk(rnd: () => number, radius: number, height: number, lean: number) {
  const rings = 34, seg = 20, g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const seedA = rnd() * 50, dir = rnd() * 6.28;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, y = height * t ** 1.25 - 0.25, flare = 1 + 1.15 * Math.exp(-Math.max(0, y + 0.1) * 4.2);
    const bx = Math.cos(dir) * lean * y * y * 0.12 + 0.05 * Math.sin(y * 1.9 + seedA), bz = Math.sin(dir) * lean * y * y * 0.12 + 0.05 * Math.cos(y * 1.6 + seedA);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const lobes = 1 + (flare - 1) * 0.42 * Math.sin(a * 5 + seedA) + 0.16 * (fbm2(c * 1.7 + seedA, s * 1.7 + y * 0.9, 3) - 0.5) * 2;
      const r = radius * (1 - 0.35 * t) * flare * lobes;
      pos.push(bx + c * r, y, bz + s * r);
      uv.push((i / seg) * Math.max(1, Math.round(radius * 7)), y * 0.62);
      if (i < seg && j < rings) { const p = j * (seg + 1) + i; idx.push(p, p + seg + 1, p + 1, p + 1, p + seg + 1, p + seg + 2); }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const top = (y: number) => new THREE.Vector3(Math.cos(dir) * lean * y * y * 0.12, y, Math.sin(dir) * lean * y * y * 0.12);
  return { g, top };
}

function branch(from: THREE.Vector3, to: THREE.Vector3, r: number, rnd: () => number) {
  const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3((rnd() - 0.5) * 0.4, 0.25 + rnd() * 0.3, (rnd() - 0.5) * 0.4));
  const c = new THREE.CatmullRomCurve3([from, from.clone().lerp(mid, 0.5).add(new THREE.Vector3(0, 0.1, 0)), mid, to]);
  const g = new THREE.TubeGeometry(c, 22, r, 7);
  const p = g.attributes.position, center = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= 22; i++) {
    c.getPointAt(i / 22, center);
    for (let j = 0; j <= 7; j++) { const k = i * 8 + j; v.fromBufferAttribute(p, k).sub(center).multiplyScalar(1 - 0.8 * (i / 22)).add(center); p.setXYZ(k, v.x, v.y, v.z); }
  }
  g.computeVertexNormals();
  return { g, c };
}

/** Fronds of the leaf sheet: [u0, v0, u1, v1] with v measured from the top, stalk side first. */
const FRONDS: [number, number, number, number][] = [[0.16, 0.02, 0.99, 0.47], [0.0, 0.33, 0.43, 0.69], [0.99, 0.59, 0.25, 0.99]];
function frond([u0, v0, u1, v1]: [number, number, number, number]) {
  const w = 1, h = Math.abs((v1 - v0) / (u1 - u0)), g = new THREE.PlaneGeometry(w, h, 4, 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 0.5, y = p.getY(i);
    p.setXYZ(i, x, -0.28 * x * x - 0.35 * Math.abs(y), y);
    uv.setXY(i, u0 + (u1 - u0) * x, v0 + (v1 - v0) * (y / h + 0.5));
  }
  g.computeVertexNormals();
  return g;
}

export interface Creek {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  perches: { x: number; z: number; surface: PerchSurface }[];
  /** Standing height at a point: a stone if there is one, else the creek bed or bank. */
  standing(x: number, z: number): number;
  setQuality(q: Quality): void;
  update(dt: number): void;
  dispose(): void;
}

export function buildCreek(a: CreekAssets): Creek {
  const group = new THREE.Group(), rnd = seeded(20260214);
  const scalable: { mesh: THREE.InstancedMesh; full: number }[] = [];
  const owned: { dispose(): void }[] = [];
  const add = <T extends THREE.Object3D>(o: T, dry = false) => { if (dry) o.traverse((c) => c.layers.set(DRY_LAYER)); group.add(o); return o; };
  add(terrain(a));

  // ---- rocks
  const rockMat = (kit: string) => withSun(new THREE.MeshStandardMaterial({ map: a.kits[kit].map, normalMap: a.kits[kit].normalMap, roughness: 0.92, color: kit === 'rocks_a' ? 0xb3aa98 : 0xc9bda6 }), { wet: true, moss: true, key: 'rock' });
  const mats = { rocks_a: rockMat('rocks_a'), rocks_b: rockMat('rocks_b') };
  const rockGeo = (name: string) => (name.startsWith('a') ? a.kits.rocks_a.geo[name] : a.kits.rocks_b.geo[name]);
  const rockMatOf = (name: string) => (name.startsWith('a') ? mats.rocks_a : mats.rocks_b);
  for (const r of ROCKS) {
    const m = new THREE.Mesh(rockGeo(r.mesh), rockMatOf(r.mesh));
    m.position.set(r.x, r.y, r.z);
    m.rotation.y = r.rot;
    m.scale.set(r.s, r.s * (r.sy ?? 1), r.s);
    m.castShadow = m.receiveShadow = true;
    add(m);
  }
  const perches = PERCHES.map((p) => {
    const m = new THREE.Mesh(rockGeo(p.mesh), mats.rocks_b);
    m.geometry.computeBoundingBox();
    const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3()).setY(0).multiply(new THREE.Vector3(...p.scale)).applyAxisAngle(new THREE.Vector3(0, 1, 0), p.rot);
    m.position.set(p.x - c.x, p.top, p.z - c.z);
    m.rotation.y = p.rot;
    m.scale.set(...p.scale);
    m.castShadow = m.receiveShadow = true;
    add(m);
    return { x: p.x, z: p.z, surface: surfaceOf(m) };
  });

  // ---- scattered instances
  const dummy = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3();
  const clear = (x: number, z: number, m: number) => OBSTACLES.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + m);
  function scatter(geo: THREE.BufferGeometry, mat: THREE.Material, count: number, place: (i: number) => { x: number; z: number; s: number; dy?: number; tilt?: number; y?: number } | null, o: { shadow?: boolean; dry?: boolean; scale?: boolean; tint?: number } = {}) {
    const m = new THREE.InstancedMesh(geo, mat, count);
    let n = 0;
    const color = new THREE.Color();
    for (let i = 0, tries = 0; i < count && tries < count * 30; tries++) {
      const p = place(i);
      if (!p) continue;
      const y = p.y ?? groundHeight(p.x, p.z), e = 0.08;
      nrm.set(groundHeight(p.x - e, p.z) - groundHeight(p.x + e, p.z), 2 * e, groundHeight(p.x, p.z - e) - groundHeight(p.x, p.z + e)).normalize().lerp(up, 1 - (p.tilt ?? 0.6)).normalize();
      dummy.position.set(p.x, y + (p.dy ?? 0), p.z);
      dummy.quaternion.setFromUnitVectors(up, nrm).multiply(new THREE.Quaternion().setFromAxisAngle(up, rnd() * 6.283));
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      m.setMatrixAt(n, dummy.matrix);
      const t = 1 + (rnd() - 0.5) * (o.tint ?? 0.3);
      m.setColorAt(n, color.setRGB(t * (1 + (rnd() - 0.5) * 0.12), t, t * 0.94));
      n++; i++;
    }
    m.count = n;
    m.castShadow = o.shadow ?? false;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    add(m, o.dry);
    if (o.scale !== false) scalable.push({ mesh: m, full: n });
    return m;
  }
  const point = () => ({ x: range(rnd, -7.5, 7.5), z: range(rnd, -6.5, 6.5) });
  const onBank = (d0: number, d1: number, s0: number, s1: number, patch = 0) => () => {
    // Denser near the water, thinning outwards, and grouped in patches rather than evenly sprinkled.
    const z = range(rnd, -7.5, 7), side = rnd() < 0.5 ? -1 : 1, d = d0 + (d1 - d0) * rnd() ** 1.5, x = creekX(z) + side * (halfWidth(z) + d), sd = shore(x, z);
    if (sd < d0 || sd > d1 + 0.4 || !clear(x, z, 0.02)) return null;
    if (patch && noise2(x * 0.9 + patch * 13, z * 0.9 - patch * 7) < 0.48) return null;
    return { x, z, s: range(rnd, s0, s1) };
  };
  for (const [i, name] of (['b7', 'b8', 'b9', 'b11', 'b12'] as const).entries()) {
    scatter(rockGeo(name), mats.rocks_b, 24, () => { const p = point(), d = shore(p.x, p.z); return d > -0.75 && d < 0.3 && clear(p.x, p.z, 0.08) ? { ...p, s: range(rnd, 0.07, 0.2), dy: -0.02 } : null; }, { shadow: true, scale: false });
    scatter(rockGeo(name), mats.rocks_b, 16, () => { const p = point(), d = shore(p.x, p.z); return d < -0.5 && p.z > -3 && clear(p.x, p.z, 0.1) ? { ...p, s: range(rnd, 0.04, 0.12), dy: -0.015 - i * 0.002 } : null; }, { scale: false });
  }
  const leafMat = (kit: string, o: { translucent: number; wind: number; cut?: number; color?: number }) => {
    const k = a.kits[kit];
    return withSun(new THREE.MeshStandardMaterial({ map: k.map, normalMap: k.normalMap, color: o.color ?? 0xffffff, roughness: 0.72, alphaTest: o.cut ?? 0.42, side: THREE.DoubleSide }), { wind: o.wind, translucent: o.translucent, key: kit });
  };
  const fern = leafMat('fern', { translucent: 1.3, wind: 0.055, color: 0xe6e8b4 });
  scatter(a.kits.fern.geo.fern_b, fern, 95, onBank(0.12, 5.6, 0.5, 1.0, 1), { shadow: true, dry: true });
  scatter(a.kits.fern.geo.fern_c, fern, 95, onBank(0.12, 5.6, 0.5, 1.0, 1), { shadow: true, dry: true });
  scatter(a.kits.fern.geo.fern_a, fern, 110, onBank(0.05, 4.4, 0.5, 0.95, 2), { shadow: true, dry: true });
  scatter(a.kits.fern.geo.fern_d, fern, 110, onBank(0.05, 4.4, 0.5, 0.95, 2), { shadow: true, dry: true });
  const grass = leafMat('grass', { translucent: 0.8, wind: 0.16, cut: 0.35, color: 0xb9c48f });
  for (let i = 0; i < 5; i++) scatter(a.kits.grass.geo[`grass_${i}`], grass, 105, onBank(0.02, 2.2, 0.55, 1.15, i % 2 ? 3 : 0), { dry: true });
  const nettle = leafMat('nettle', { translucent: 0.7, wind: 0.09, color: 0xc4d3a2 });
  for (let i = 0; i < 3; i++) scatter(a.kits.nettle.geo[`nettle_${i}`], nettle, 44, onBank(0.2, 2.8, 1.0, 1.9, 4), { dry: true });
  const weed = leafMat('weed', { translucent: 0.7, wind: 0.05, color: 0xb6c594 });
  for (const n of ['a', 'b', 'c']) scatter(a.kits.weed.geo[`weed_${n}`], weed, 44, onBank(0.03, 1.8, 0.9, 1.7), { dry: true });
  const sorrel = leafMat('sorrel', { translucent: 0.5, wind: 0.04, color: 0xaebf86, cut: 0.4 });
  for (const n of ['a', 'b', 'e']) scatter(a.kits.sorrel.geo[`sorrel_${n}`], sorrel, 380, onBank(0.02, 1.7, 0.8, 1.6, 5), { dry: true });
  const peri = leafMat('periwinkle', { translucent: 0.6, wind: 0.07, cut: 0.4, color: 0xd6dcc0 });
  for (const n of ['03', '05']) scatter(a.kits.periwinkle.geo[`peri_${n}`], peri, 9, onBank(0.4, 2.4, 0.7, 1.0, 6), { dry: true });

  // ---- roots, stump, log
  const prop = (kit: string, x: number, z: number, s: number, rot: number, dy: number, tilt = 0) => {
    const k = a.kits[kit], m = new THREE.Mesh(Object.values(k.geo)[0], withSun(new THREE.MeshStandardMaterial({ map: k.map, normalMap: k.normalMap, roughness: 0.92 }), { wet: true, key: 'rock' }));
    m.position.set(x, groundHeight(x, z) + dy, z);
    m.rotation.set(0, rot, tilt);
    m.scale.setScalar(s);
    m.castShadow = m.receiveShadow = true;
    return add(m);
  };
  prop('roots', -3.35, 0.35, 0.72, 1.45, -0.1);
  prop('stump', 3.7, -0.35, 0.72, 0.6, 0.02);
  prop('log', 2.75, 2.0, 0.92, 0.95, 0.04, 0.07);
  prop('log', -2.1, -2.75, 0.8, 2.3, 0.16, -0.12);

  // ---- trees
  a.bark.map.colorSpace = THREE.SRGBColorSpace;
  const bark = withSun(new THREE.MeshStandardMaterial({ map: a.bark.map, normalMap: a.bark.normal, roughness: 0.95, color: 0xb8a78e }), { key: 'bark' });
  const trees: [number, number, number, number][] = [[-3.75, -0.35, 0.27, 0.5], [3.95, -2.0, 0.31, 0.4], [-4.3, -3.1, 0.22, 0.3], [2.9, -4.9, 0.2, 0.5], [-2.2, -5.4, 0.24, 0.2], [5.2, 0.9, 0.24, 0.3], [-5.4, 1.9, 0.3, 0.4], [0.9, -6.6, 0.2, 0.2], [-6.4, -1.8, 0.2, 0.3], [6.6, -3.6, 0.26, 0.4], [4.6, 3.6, 0.24, 0.5]];
  const tips: { c: THREE.CatmullRomCurve3; n: number }[] = [];
  for (const [i, [x, z, r, lean]] of trees.entries()) {
    const t = trunk(rnd, r, 7.5, lean), m = new THREE.Mesh(t.g, bark), base = new THREE.Vector3(x, groundHeight(x, z), z);
    m.position.copy(base);
    m.castShadow = m.receiveShadow = true;
    add(m, true);
    owned.push(t.g);
    const count = i < 6 ? 5 : 3;
    for (let k = 0; k < count; k++) {
      const y = range(rnd, 2.3, 4.6), from = t.top(y).add(base), toward = Math.atan2(-z * 0.4 - 0.4 - z * 0.2, -x) + range(rnd, -1.15, 1.15), len = range(rnd, 1.4, 2.7);
      const to = from.clone().add(new THREE.Vector3(Math.cos(toward) * len, range(rnd, -0.25, 0.7), Math.sin(toward) * len)), b = branch(from, to, r * range(rnd, 0.16, 0.26), rnd), bm = new THREE.Mesh(b.g, bark);
      bm.castShadow = true;
      add(bm, true);
      owned.push(b.g);
      tips.push({ c: b.c, n: 15 });
    }
  }
  const leaf = withSun(new THREE.MeshStandardMaterial({ map: a.leaves, roughness: 0.7, alphaTest: 0.38, side: THREE.DoubleSide, color: 0xd2d08c }), { wind: 0, translucent: 1.35, key: 'canopy' });
  for (const [vi, f] of FRONDS.entries()) {
    const g = frond(f), total = tips.reduce((s, t) => s + t.n, 0), m = new THREE.InstancedMesh(g, leaf, total), q = new THREE.Vector3(), c = new THREE.Color();
    let n = 0;
    for (const t of tips) {
      for (let k = 0; k < t.n; k++) {
        t.c.getPointAt(clamp(0.3 + 0.7 * ((k + rnd()) / t.n), 0, 1), q);
        dummy.position.copy(q).add(new THREE.Vector3(range(rnd, -0.12, 0.12), range(rnd, -0.1, 0.12), range(rnd, -0.12, 0.12)));
        dummy.rotation.set(range(rnd, -0.5, 0.5), rnd() * 6.283, range(rnd, -0.75, 0.25), 'YXZ');
        dummy.scale.setScalar(range(rnd, 0.42, 0.85) * (vi === 0 ? 1 : 0.8));
        dummy.updateMatrix();
        m.setMatrixAt(n, dummy.matrix);
        const s = range(rnd, 0.7, 1.1);
        m.setColorAt(n++, c.setRGB(s, s * range(rnd, 0.9, 1), s * 0.8));
      }
    }
    m.frustumCulled = false;
    add(m, true);
    scalable.push({ mesh: m, full: n });
    owned.push(g);
  }

  // ---- waterfall
  const fall = waterfall();
  add(fall, true);
  owned.push(fall.geometry, fall.material as THREE.Material);

  // ---- backdrop and light
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { tMap: { value: a.backdrop } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; varying vec3 vDir;
      ${SKY}
      void main(){ gl_FragColor = vec4(sky(tMap, normalize(vDir), 0.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  add(dome, true);
  owned.push(dome.geometry, dome.material);

  const sun = new THREE.DirectionalLight(0xffc988, 9.5);
  sun.position.copy(fx.uSunDir.value).multiplyScalar(9);
  sun.castShadow = true;
  sun.shadow.camera.left = sun.shadow.camera.bottom = -4.2;
  sun.shadow.camera.right = sun.shadow.camera.top = 4.2;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 18;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 3;
  sun.shadow.camera.layers.enable(DRY_LAYER);
  group.add(sun, sun.target);
  group.add(new THREE.HemisphereLight(0xe6e2bc, 0x5a4a2c, 0.55));

  return {
    group, sun, perches,
    standing(x, z) {
      let h = groundHeight(x, z);
      for (const p of perches) if (Math.hypot(x - p.x, z - p.z) < 0.8) h = Math.max(h, p.surface.height(x, z) ?? -9);
      return h;
    },
    setQuality(q) {
      for (const s of scalable) s.mesh.count = Math.round(s.full * DENSITY[q]);
      const size = { low: 1024, medium: 2048, high: 4096 }[q];
      if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null as never; }
    },
    update(dt) { fx.uTime.value += dt; },
    dispose() {
      owned.forEach((d) => d.dispose());
      group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()); if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); });
      sun.dispose();
    },
  };
}

/** Samples the forest panorama by direction, turned so its low sun sits behind the waterfall. */
export const SKY = /* glsl */ `
  vec3 sky(sampler2D map, vec3 d, float bias) {
    vec2 uv = vec2(fract(atan(d.z, d.x) * 0.15915494 + 0.5 + 0.2525), acos(clamp(d.y, -1.0, 1.0)) * 0.31830989);
    vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
    float k = exp2(bias);
    vec3 c = textureGrad(map, vec2(uv.x, min(uv.y / 0.625, 0.995)), dx * k, dy * k / 0.625).rgb;
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(vec3(l), c, 0.78) * vec3(1.06, 0.95, 0.80);
    return c * c * 1.15 + c * 0.42;
  }`;

function waterfall() {
  const nu = 28, nv = 60, pos: number[] = [], uv: number[] = [], idx: number[] = [], cx = creekX(FALL_Z);
  for (let j = 0; j <= nv; j++) {
    const t = j / nv;
    // Upstream run, rounded lip, then a free fall with a slight outward throw.
    const run = 0.32, k = clamp((t - run) / (1 - run), 0, 1);
    for (let i = 0; i <= nu; i++) {
      const s = i / nu - 0.5, edge = noise2(i * 0.8, 3) * 0.05, w = 0.98 + 0.14 * k;
      const z = t < run ? FALL_Z - 2.6 * (1 - t / run) ** 1.4 : FALL_Z + 0.44 * Math.sqrt(k) + edge * k + 0.05 * Math.sin(i * 1.1) * k;
      const y = t < run ? UPPER_WATER + 0.05 : UPPER_WATER + 0.05 - (UPPER_WATER + 0.12) * k ** 1.55;
      pos.push(cx + s * w + (t < run ? creekX(z) - cx : 0), y, z);
      uv.push(s + 0.5, t < run ? (t / run) * 1.2 : 1.2 + k);
      if (i < nu && j < nv) { const p = j * (nu + 1) + i; idx.push(p, p + nu + 1, p + 1, p + 1, p + nu + 1, p + nu + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: fx.uTime, uNoise: fx.uNoise },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform sampler2D uNoise; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float fall = smoothstep(1.12, 1.35, vUv.y);
        float t = uTime * mix(0.35, 1.05, fall);
        float a = texture2D(uNoise, vec2(vUv.x * 1.7, vUv.y * 0.22 - t * 0.42)).r;
        float b = texture2D(uNoise, vec2(vUv.x * 4.3 + 0.3, vUv.y * 0.34 - t * 0.72)).r;
        float c = texture2D(uNoise, vec2(vUv.x * 9.0 + 0.7, vUv.y * 0.6 - t * 1.1)).r;
        float streak = a * 0.45 + b * 0.35 + c * 0.25;
        float edge = smoothstep(0.0, 0.16, vUv.x + (a - 0.5) * 0.22) * (1.0 - smoothstep(0.84, 1.0, vUv.x - (b - 0.5) * 0.22));
        float white = smoothstep(0.46, 0.72, streak + fall * 0.10 + smoothstep(1.7, 2.2, vUv.y) * 0.14);
        float body = mix(0.34, 0.30, fall);
        vec3 col = mix(vec3(0.20, 0.30, 0.25), vec3(1.0, 0.95, 0.84) * 1.25, white * mix(0.4, 1.0, fall));
        float spec = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.0);
        col += vec3(1.0, 0.8, 0.5) * 0.14 * spec * b;
        gl_FragColor = vec4(col, edge * max(body * (0.6 + a), white * 0.86) * (1.0 - smoothstep(2.02, 2.22, vUv.y + (c - 0.5) * 0.3)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.renderOrder = 4;
  m.name = 'waterfall';
  return m;
}
