/** Dev-only page: renders the creek from any camera. ?p=x,y,z&l=x,y,z&f=fov&q=high&t=seconds */
import * as THREE from 'three';
import { loadCreek } from './components/environment/assets';
import { buildCreek, DRY_LAYER } from './components/environment/buildCreek';
import { buildNoiseTexture, fx } from './components/environment/sunFx';
import { Water } from './components/environment/Water';
import type { Quality } from './types';
import { Progress } from './utils/loader';

const q = new URLSearchParams(location.search), vec = (k: string, d: string) => (q.get(k) ?? d).split(',').map(Number) as [number, number, number];
const quality = (q.get('q') ?? 'high') as Quality;
(async () => {
  buildNoiseTexture();
  const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  gl.setSize(innerWidth, innerHeight);
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  document.getElementById('root')!.append(gl.domElement);
  const a = await loadCreek(new Progress(() => {}), false), scene = new THREE.Scene(), creek = buildCreek(a), water = new Water(a.backdrop);
  scene.environment = a.hdr;
  scene.environmentIntensity = 0.45;
  scene.environmentRotation.y = 1.587;
  scene.fog = new THREE.FogExp2(0x9aa878, 0.028);
  scene.add(creek.group, water.mesh);
  creek.setQuality(quality);
  water.setQuality(quality);
  const cam = new THREE.PerspectiveCamera(Number(q.get('f') ?? 38), innerWidth / innerHeight, 0.08, 80);
  cam.position.set(...vec('p', '0.4,1.15,4.6'));
  cam.lookAt(...vec('l', '0,0.15,-0.6'));
  cam.layers.enable(DRY_LAYER);
  fx.uTime.value = Number(q.get('t') ?? 20);
  water.ripple(0, 0.9, 1);
  fx.uTime.value += 0.8;
  water.prepare(gl, scene, cam);
  gl.render(scene, cam);
  const i = gl.info.render;
  document.title = `ready ${i.calls} calls ${i.triangles} tris`;
})().catch((e) => { console.error(e, e.cause); document.title = 'error'; });
