/**
 * Development-only model viewer (npm run dev -> /viewer.html). Not part of the production build.
 * ?cat=oyen&clip=walk&t=0.4&az=60&el=10&d=1.4&y=0.18&q=high   (omit t to play, drag is not needed)
 */
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { CatActor } from './components/characters/CatActor';
import type { CatId, ClipName, Quality } from './types';

const p = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(p.get(k) ?? d);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x3d4d43);
const sun = new THREE.DirectionalLight(0xffdcae, 3.2);
sun.position.set(-2, 2.2, -1.2);
sun.castShadow = true;
sun.shadow.camera.left = sun.shadow.camera.bottom = -1; sun.shadow.camera.right = sun.shadow.camera.top = 1;
sun.shadow.normalBias = 0.01;
scene.add(sun, new THREE.HemisphereLight(0xdfeee0, 0x4a4434, 0.5));
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x59624f, roughness: 1 }));
floor.receiveShadow = true;
scene.add(floor);
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.02, 50);
const cats: CatActor[] = [];
(async () => {
  const pm = new THREE.PMREMGenerator(renderer);
  const hdr = await new HDRLoader().loadAsync('./assets/environment/forest_1k.hdr').catch(() => null);
  if (hdr) scene.environment = pm.fromEquirectangular(hdr).texture;
  const ids = (p.get('cat') ?? 'oyen').split(',') as CatId[];
  const clips = (p.get('clip') ?? 'idle').split(',') as ClipName[];
  const n = Math.max(ids.length, clips.length);
  for (let i = 0; i < n; i++) {
    const c = await CatActor.create(ids[i % ids.length], (p.get('q') ?? 'high') as Quality);
    c.root.position.x = (i - (n - 1) / 2) * num('gap', 0.6);
    c.uniforms.uSun.value.copy(sun.position).normalize();
    c.wet = num('wet', 0);
    c.play(clips[i % clips.length], { fade: 0 });
    scene.add(c.root);
    cats.push(c);
  }
  const az = THREE.MathUtils.degToRad(num('az', 60)), el = THREE.MathUtils.degToRad(num('el', 10)), d = num('d', 1.4);
  const c = new THREE.Vector3(num('x', 0), num('y', 0.18), num('z', 0));
  cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d).add(c);
  cam.lookAt(c);
  if (p.has('t')) { cats.forEach((k) => k.update(num('t', 0) * k.duration(k.current))); renderer.render(scene, cam); document.title = 'ready'; return; }
  let last = performance.now();
  renderer.setAnimationLoop((now) => { cats.forEach((k) => k.update((now - last) / 1000)); last = now; renderer.render(scene, cam); });
})().catch((err) => { document.getElementById('t')!.textContent = String(err); document.title = 'error'; });
