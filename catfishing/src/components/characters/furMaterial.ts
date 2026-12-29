import * as THREE from 'three';
import { injectSun } from '../environment/sunFx';

/**
 * Real-time shell fur. One instanced draw stacks N copies of the skin, each pushed further along
 * the comb direction baked into the model (attribute _fur: xyz = lie of the coat, w = hair length in
 * metres). Hairs are cones in a tiling strand texture, so each shell shows thinner cross-sections.
 */
let strandTexture: THREE.DataTexture | null = null;

function strands(): THREE.DataTexture {
  if (strandTexture) return strandTexture;
  const n = 512;
  const cell = 5;
  const data = new Uint8Array(n * n * 4);
  let seed = 1234567;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const g = Math.floor(n / cell);
  for (let gy = 0; gy < g; gy++) {
    for (let gx = 0; gx < g; gx++) {
      const cx = (gx + 0.15 + rnd() * 0.7) * cell;
      const cy = (gy + 0.15 + rnd() * 0.7) * cell;
      const height = 0.55 + 0.45 * rnd();
      const tint = rnd();
      const r = cell * (0.62 + rnd() * 0.22);
      for (let y = Math.floor(cy - r); y <= cy + r; y++) {
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
          if (d >= 1) continue;
          const v = height * (1 - d * d) * 255;
          const i = ((((y % n) + n) % n) * n + (((x % n) + n) % n)) * 4;
          if (v > data[i]) {
            data[i] = v;
            data[i + 1] = tint * 255;
          }
        }
      }
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return (strandTexture = t);
}

export interface FurUniforms {
  uLayers: { value: number };
  uLength: { value: number };
  uLie: { value: number };
  uWet: { value: number };
  uBreath: { value: number };
  uRoot: { value: number };
  uRim: { value: THREE.Color };
  uSun: { value: THREE.Vector3 };
  uTime: { value: number };
  uStrands: { value: THREE.Texture };
  uMask: { value: THREE.Texture };
  uDensity: { value: number };
  uTint: { value: number };
}

export function furUniforms(mask: THREE.Texture): FurUniforms {
  return {
    uLayers: { value: 20 }, uLength: { value: 1 }, uLie: { value: 0.75 }, uWet: { value: 0 }, uBreath: { value: 0 },
    uRoot: { value: 0.5 }, uRim: { value: new THREE.Color(1, 0.8, 0.55) }, uSun: { value: new THREE.Vector3(0, 1, 0) },
    uTime: { value: 0 }, uStrands: { value: strands() }, uMask: { value: mask }, uDensity: { value: 6 }, uTint: { value: 0.18 },
  };
}

const BREATH = /* glsl */ `
  float breathMask = smoothstep(-0.16, -0.05, position.z) * (1.0 - smoothstep(0.08, 0.17, position.z)) * (1.0 - smoothstep(0.22, 0.30, position.y)) * step(0.14, position.y);
  transformed += normal * uBreath * breathMask * 0.0035;`;

/** The opaque skin under the fur: same coat, darker roots, follows the same breathing. */
export function makeSkinMaterial(map: THREE.Texture, u: FurUniforms) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.82, metalness: 0, specularIntensity: 0.45 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    injectSun(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBreath;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${BREATH}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMask; uniform float uRoot; uniform float uWet;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float furry = texture2D(uMask, vMapUv).r;
        diffuseColor.rgb *= mix(1.0, uRoot + 0.12, smoothstep(0.35, 0.9, furry)) * (1.0 - 0.35 * uWet);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(0.42, 0.9, smoothstep(0.2, 0.8, furry)), 0.4, uWet * 0.7);`);
  };
  return m;
}

export function makeFurMaterial(map: THREE.Texture, u: FurUniforms) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.74, metalness: 0, specularIntensity: 0.22 });
  m.alphaToCoverage = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    injectSun(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 _fur;
        uniform float uLayers; uniform float uLength; uniform float uLie; uniform float uWet; uniform float uBreath; uniform float uTime;
        varying float vShell;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${BREATH}
        float shell = (float(gl_InstanceID) + 1.0) / uLayers;
        vShell = shell;
        float hair = _fur.w * uLength * mix(1.0, 0.55, uWet);
        float lie = mix(uLie, 1.35, uWet);
        float sway = sin(uTime * 1.7 + position.z * 26.0 + position.y * 17.0) * 0.06 * shell;
        vec3 grow = normal * shell * (1.0 - 0.34 * lie * shell) + _fur.xyz * (lie * shell * shell * 0.85 + sway);
        transformed += grow * hair;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uStrands; uniform sampler2D uMask; uniform float uRoot; uniform float uWet; uniform float uDensity; uniform float uTint;
        uniform vec3 uRim; uniform vec3 uSun; varying float vShell;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float reach = texture2D(uMask, vMapUv).r;
        vec4 hairTex = texture2D(uStrands, vMapUv * uDensity);
        vec4 clump = texture2D(uStrands, vMapUv * uDensity * 0.11 + 0.31);
        float tall = hairTex.r * mix(0.72, 1.15, clump.r) * smoothstep(0.12, 0.75, reach);
        float cut = vShell * 0.93;
        float cover = smoothstep(cut - 0.045, cut + 0.075, tall);
        if (cover < 0.08) discard;
        diffuseColor.a = cover;
        float up = mix(uRoot, 1.10, pow(vShell, 0.8));
        diffuseColor.rgb *= up * mix(1.0 - uTint, 1.0 + uTint, hairTex.g) * (1.0 - 0.42 * uWet * (1.0 - 0.6 * dot(diffuseColor.rgb, vec3(0.33))));`)
      .replace('#include <opaque_fragment>', `
        // Light that grazes and leaks through the hair tips against the low sun.
        float graze = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)) + 1e-4, 2.6);
        vec3 sunV = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
        float behind = saturate(0.35 + 0.65 * dot(normalize(vViewPosition), -sunV));
        outgoingLight += diffuseColor.rgb * vec3(0.15, 0.145, 0.12) * vShell; // light bounced back by the creek
        outgoingLight += (diffuseColor.rgb * 0.85 + 0.035) * uRim * graze * behind * vShell * (1.0 - 0.7 * uWet);
        #include <opaque_fragment>`);
  };
  return m;
}
