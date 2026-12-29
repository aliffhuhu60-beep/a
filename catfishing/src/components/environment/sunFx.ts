import * as THREE from 'three';
import { SUN } from './layout';

/**
 * Shared sunlight treatment for every lit material: moving leaf shadow, underwater caustics and the
 * dark, glossy band of wet stone at the waterline. It scales the sun only, so ambient light stays calm.
 */
export const fx = {
  uTime: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
  uSunDir: { value: new THREE.Vector3(...SUN).normalize() },
  uCaustics: { value: 1 },
};

/** r: soft fbm, g: caustic web, b/a: ripple slope. Tiles in both directions. */
export function buildNoiseTexture(n = 256) {
  let seed = 9871;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const layer = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    return (x: number, y: number) => {
      const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v);
      let a = u - i, b = v - j;
      a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10);
      const at = (p: number, q: number) => g[(q % cells) * cells + (p % cells)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const soft = [layer(5), layer(11), layer(23), layer(47)], hgt = [layer(7), layer(16), layer(33), layer(64)];
  const cells = 9, pts = Array.from({ length: cells * cells }, () => [rnd(), rnd()]);
  const height = new Float32Array(n * n), data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) height[y * n + x] = hgt[0](x, y) + 0.5 * hgt[1](x, y) + 0.25 * hgt[2](x, y) + 0.1 * hgt[3](x, y);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      data[k] = 255 * ((soft[0](x, y) + 0.5 * soft[1](x, y) + 0.25 * soft[2](x, y) + 0.12 * soft[3](x, y)) / 1.87);
      const wx = (x / n) * cells + 0.35 * (soft[1](x, y) - 0.5), wy = (y / n) * cells + 0.35 * (soft[1](y, x) - 0.5);
      let f1 = 9, f2 = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(wx) + i, cy = Math.floor(wy) + j, p = pts[(((cy % cells) + cells) % cells) * cells + (((cx % cells) + cells) % cells)];
          const d = Math.hypot(cx + p[0] - wx, cy + p[1] - wy);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
        }
      }
      data[k + 1] = 255 * Math.pow(Math.max(0, 1 - (f2 - f1) * 1.6), 3);
      const at = (p: number, q: number) => height[((q + n) % n) * n + ((p + n) % n)];
      data[k + 2] = 127.5 + THREE.MathUtils.clamp((at(x - 1, y) - at(x + 1, y)) * 900, -127, 127);
      data[k + 3] = 127.5 + THREE.MathUtils.clamp((at(x, y - 1) - at(x, y + 1)) * 900, -127, 127);
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  fx.uNoise.value = t;
  return t;
}

const DECL = /* glsl */ `
  uniform float uTime; uniform sampler2D uNoise; uniform vec3 uSunDir; uniform float uCaustics;
  vec3 fxWorld() { return (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition; }
  float fxCaustic(vec2 p) {
    float a = texture2D(uNoise, p * 0.42 + vec2(uTime * 0.021, uTime * 0.032)).g;
    float b = texture2D(uNoise, p * 0.36 + vec2(-uTime * 0.026, uTime * 0.017) + 0.37).g;
    return min(a, b);
  }
  float fxSun(vec3 w) {
    vec2 p = w.xz - uSunDir.xz / uSunDir.y * w.y;
    vec2 sway = vec2(sin(uTime * 0.31), cos(uTime * 0.23)) * 0.012;
    float n = texture2D(uNoise, p * 0.052 + sway).r * 0.62 + texture2D(uNoise, p * 0.17 - sway * 1.7 + 0.4).r * 0.38;
    float sun = mix(0.14, 1.12, smoothstep(0.40, 0.505, n));
    if (w.y < 0.02) {
      vec2 q = w.xz - uSunDir.xz * w.y * 0.7;
      sun *= mix(1.0, 0.62 + 2.3 * fxCaustic(q * 1.55), uCaustics * (1.0 - smoothstep(-0.1, 0.02, w.y)));
    }
    return sun;
  }`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= fxSunHere;',
);
if (!LIGHTS.includes('fxSunHere')) console.warn('sunFx: three.js light chunk changed, dappled light is off');

type Shader = THREE.WebGLProgramParametersWithUniforms;
export function injectSun(s: Shader) {
  s.uniforms.uNoise = fx.uNoise;
  s.uniforms.uSunDir = fx.uSunDir;
  s.uniforms.uCaustics = fx.uCaustics;
  s.uniforms.uTime ??= fx.uTime;
  const decl = s.fragmentShader.includes('uniform float uTime;') ? DECL.replace('uniform float uTime;', '') : DECL;
  s.fragmentShader = s.fragmentShader
    .replace('#include <clipping_planes_pars_fragment>', `${decl}\n#include <clipping_planes_pars_fragment>`)
    .replace('#include <lights_fragment_begin>', `float fxSunHere = fxSun(fxWorld());\n${LIGHTS}`);
}

export interface FxOptions { wet?: boolean; moss?: boolean; wind?: number; translucent?: number; extra?: (s: Shader) => void; key?: string }
/** Adds the sun treatment (and optional wet line, wind sway, leaf translucency) to a standard material. */
export function withSun<T extends THREE.Material>(m: T, o: FxOptions = {}): T {
  m.onBeforeCompile = (s) => {
    o.extra?.(s);
    if (o.wind) {
      s.uniforms.uTime = fx.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 fxO = instanceMatrix[3].xyz;
        #else
          vec3 fxO = position * 0.7;
        #endif
        float fxH = max(position.y, 0.0) * ${o.wind.toFixed(3)};
        float fxP = uTime * 1.3 + fxO.x * 1.7 + fxO.z * 2.3;
        transformed.x += (sin(fxP) + 0.5 * sin(fxP * 2.7 + position.z * 6.0)) * fxH;
        transformed.z += cos(fxP * 0.8 + position.x * 5.0) * fxH;`);
    }
    injectSun(s);
    if (o.wet) {
      s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 fxW = fxWorld();
        float fxWet = (1.0 - smoothstep(0.015, 0.10, fxW.y + (texture2D(uNoise, fxW.xz * 0.6).r - 0.5) * 0.12));
        diffuseColor.rgb *= mix(1.0, 0.55, fxWet);
        roughnessFactor = mix(roughnessFactor, 0.28, fxWet);`);
    }
    if (o.moss) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMossN;').replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        #ifdef USE_INSTANCING
          vMossN = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;
        #else
          vMossN = mat3(modelMatrix) * objectNormal;
        #endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMossN;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 mw = fxWorld(); float soft = texture2D(uNoise, mw.xz * 0.55 + mw.y * 0.3).r, tuft = texture2D(uNoise, mw.xz * 5.3 + mw.y * 2.1).r, fleck = texture2D(uNoise, mw.zx * 17.0 + mw.y * 9.0).r;
          float m = smoothstep(0.30, 0.95, normalize(vMossN).y + (soft - 0.5) * 1.5 + (tuft - 0.5) * 0.7 - 0.12) * smoothstep(0.02, 0.09, mw.y);
          vec3 mc = mix(vec3(0.022, 0.036, 0.008), vec3(0.125, 0.150, 0.030), smoothstep(0.28, 0.72, tuft * 0.55 + fleck * 0.45));
          diffuseColor.rgb = mix(diffuseColor.rgb, mc, m * 0.88); roughnessFactor = mix(roughnessFactor, 1.0, m);
          normal = normalize(normal + (texture2D(uNoise, mw.xz * 3.1).b - 0.5) * m * 0.9 * mat3(viewMatrix)[0] + (texture2D(uNoise, mw.xz * 3.1).a - 0.5) * m * 0.9 * mat3(viewMatrix)[2]); }`);
    }
    if (o.translucent) {
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
        { vec3 sv = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float thru = saturate(dot(normalize(vViewPosition), -sv) * 0.6 + 0.4) * saturate(0.35 + abs(dot(normal, sv)));
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.86, 0.45) * thru * fxSunHere * ${o.translucent.toFixed(2)}; }
        #include <opaque_fragment>`);
    }
  };
  m.customProgramCacheKey = () => `fx-${o.wet ? 1 : 0}${o.moss ? 1 : 0}-${o.wind ?? 0}-${o.translucent ?? 0}-${o.key ?? ''}`;
  return m;
}
