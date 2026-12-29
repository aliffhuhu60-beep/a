import * as THREE from 'three';
import type { Quality } from '../../types';
import { SKY } from './buildCreek';
import { creekX, FALL_Z, groundHeight } from './layout';
import { fx } from './sunFx';

const RIPPLES = 12;
const AREA = { x0: -4.6, x1: 4.6, z0: FALL_Z - 0.1, z1: 11.5 };

/** Ground height baked to a texture: gives the Low setting depth and shoreline foam without a second pass. */
function bakeBed() {
  const w = 128, h = 192, d = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[j * w + i] = groundHeight(AREA.x0 + ((i + 0.5) / w) * (AREA.x1 - AREA.x0), AREA.z0 + ((j + 0.5) / h) * (AREA.z1 - AREA.z0));
  const half = new Uint16Array(d.length);
  d.forEach((v, i) => { half[i] = THREE.DataUtils.toHalfFloat(v); });
  const t = new THREE.DataTexture(half, w, h, THREE.RedFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Creek surface: refraction with depth absorption, sky reflection, sun glitter, foam and touch ripples. */
export class Water {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private target: THREE.WebGLRenderTarget | null = null;
  private bed = bakeBed();
  private slot = 0;
  private scale = 0.5;
  private size = new THREE.Vector2();

  constructor(backdrop: THREE.Texture) {
    const geo = new THREE.PlaneGeometry(AREA.x1 - AREA.x0, AREA.z1 - AREA.z0).rotateX(-Math.PI / 2).translate((AREA.x0 + AREA.x1) / 2, 0, (AREA.z0 + AREA.z1) / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      defines: { REFRACT: 1, RIPPLES },
      uniforms: {
        uTime: fx.uTime, uNoise: fx.uNoise, uSunDir: fx.uSunDir, tSky: { value: backdrop }, tBed: { value: this.bed },
        tScene: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 80 },
        uRipples: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -99, 0)) },
        uFall: { value: new THREE.Vector2(creekX(FALL_Z), FALL_Z + 0.42) }, uArea: { value: new THREE.Vector4(AREA.x0, AREA.z0, AREA.x1 - AREA.x0, AREA.z1 - AREA.z0) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec4 vClip; varying float vZ;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 v = viewMatrix * w; vZ = -v.z; gl_Position = vClip = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; varying vec4 vClip; varying float vZ;
        uniform float uTime, uNear, uFar; uniform sampler2D uNoise, tSky, tScene, tDepth, tBed;
        uniform vec3 uSunDir; uniform vec2 uRes, uFall; uniform vec4 uRipples[RIPPLES]; uniform vec4 uArea;
        ${SKY}
        float lin(float d){ return uNear * uFar / (uFar - d * (uFar - uNear)); }
        vec2 slope(vec2 p, float s, vec2 v){ return texture2D(uNoise, p * s - v * uTime).ba * 2.0 - 1.0; }
        void main(){
          vec2 p = vW.xz;
          float fallD = length((p - uFall) * vec2(0.75, 1.0));
          float churn = exp(-fallD * 1.25);
          float bed = texture2D(tBed, (p - uArea.xy) / uArea.zw).r;
          vec2 warp = (texture2D(uNoise, p * 0.13 + 0.2).rg - 0.5) * 0.25;
          vec2 n = slope(p + warp, 0.34, vec2(0.004, 0.036)) * 0.62 + slope(p.yx * vec2(1.0, -1.0) + warp, 0.71, vec2(0.058, 0.007)) * 0.30 + slope(p, 1.9, vec2(-0.02, 0.15)) * 0.10;
          n += (slope(p, 1.3, vec2(0.0, 0.42)) + slope(p, 2.7, vec2(0.05, 0.6))) * churn * 1.4;
          float ring = 0.0;
          for (int i = 0; i < RIPPLES; i++) {
            vec4 r = uRipples[i]; float age = uTime - r.z;
            if (age < 0.0 || age > 3.4) continue;
            vec2 q = p - r.xy; float d = length(q) + 1e-4, x = d - age * 0.52;
            float w = exp(-abs(x) * 8.0) * exp(-age * 1.35) * r.w * (1.0 - smoothstep(2.4, 3.4, age));
            float wave = cos(x * 46.0) * w; n += q / d * wave * 2.6; ring += abs(wave);
          }
          vec3 N = normalize(vec3(n.x * 0.12, 1.0, n.y * 0.12));
          vec3 V = normalize(cameraPosition - vW);
          float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);

          vec3 refr; float thick; float alpha = 1.0; float shoreDepth;
          #ifdef REFRACT
            vec2 uv = vClip.xy / vClip.w * 0.5 + 0.5;
            float d0 = lin(texture2D(tDepth, uv).r) - vZ;
            vec2 off = n * 0.022 * clamp(d0 * 3.0, 0.0, 1.0) / max(vZ * 0.55, 0.6);
            float d1 = lin(texture2D(tDepth, uv + off).r) - vZ;
            if (d1 < 0.0) { off = vec2(0.0); d1 = d0; }
            refr = texture2D(tScene, uv + off).rgb;
            float ray = length(cameraPosition - vW) / vZ;
            thick = max(d1, 0.0) * ray; shoreDepth = max(d0, 0.0) * ray * max(V.y, 0.12);
          #else
            shoreDepth = max(-bed, 0.0); thick = shoreDepth / max(V.y, 0.25); refr = vec3(0.0);
          #endif
          vec3 absorb = exp(-thick * vec3(1.05, 0.52, 0.95) * 1.1);
          vec3 body = vec3(0.050, 0.075, 0.042) * (0.7 + 0.9 * texture2D(uNoise, p * 0.09).r);
          vec3 col;
          #ifdef REFRACT
            col = refr * absorb + body * (1.0 - absorb);
          #else
            alpha = clamp(1.0 - absorb.g * 0.92 + fres, 0.12, 0.93); col = body * 1.1;
          #endif
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          vec3 mirror = sky(tSky, R, 1.2) * 0.72;
          col = mix(col, mirror, fres);
          float g = pow(max(dot(R, uSunDir), 0.0), 900.0) * 26.0 + pow(max(dot(R, uSunDir), 0.0), 90.0) * 0.55;
          float shade = smoothstep(0.40, 0.52, texture2D(uNoise, (p - uSunDir.xz / uSunDir.y * vW.y) * 0.052).r * 0.62 + texture2D(uNoise, p * 0.17 + 0.4).r * 0.38);
          col += vec3(1.0, 0.80, 0.52) * g * (0.15 + 0.85 * shade);

          float web = texture2D(uNoise, p * 1.35 + n * 0.02 - vec2(0.0, uTime * 0.10)).g, fine = texture2D(uNoise, p * 3.1 + vec2(uTime * 0.03, -uTime * 0.16)).g;
          float lace = texture2D(uNoise, p * 0.8 - vec2(0.0, uTime * 0.05)).r;
          float edge = (1.0 - smoothstep(0.0, 0.055, shoreDepth)) * smoothstep(0.35, 0.62, lace) * 0.42;
          float foam = max(edge * (0.35 + web), smoothstep(0.12, 0.9, churn * 1.5 * (0.45 + web * 0.8 + fine * 0.5)));
          foam = max(foam, smoothstep(0.55, 0.95, ring * (0.6 + fine)) * 0.35);
          col = mix(col, vec3(0.92, 0.88, 0.78) * (0.55 + 0.65 * shade), clamp(foam, 0.0, 0.92));
          alpha = max(alpha, foam);
          gl_FragColor = vec4(col, alpha * smoothstep(0.0, 0.012, shoreDepth));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.renderOrder = 3;
    this.mesh.name = 'water';
  }

  setQuality(q: Quality) {
    const refract = q !== 'low';
    this.scale = q === 'high' ? 0.8 : 0.5;
    const m = this.mesh.material;
    if (refract !== !!m.defines.REFRACT) { if (refract) m.defines.REFRACT = 1; else delete m.defines.REFRACT; m.needsUpdate = true; }
    if (!refract) { this.target?.dispose(); this.target = null; }
    this.size.set(0, 0);
  }

  /** A ring on the surface, and nothing more: droplets are handled by Splash. */
  ripple(x: number, z: number, strength = 1) {
    (this.mesh.material.uniforms.uRipples.value as THREE.Vector4[])[this.slot].set(x, z, fx.uTime.value, strength);
    this.slot = (this.slot + 1) % RIPPLES;
  }

  /** Renders what lies under the surface, once per frame, before the main pass. */
  prepare(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const u = this.mesh.material.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    if (!this.mesh.material.defines.REFRACT) return;
    gl.getDrawingBufferSize(u.uRes.value);
    const w = Math.max(2, Math.round(u.uRes.value.x * this.scale)), h = Math.max(2, Math.round(u.uRes.value.y * this.scale));
    if (!this.target || this.size.x !== w || this.size.y !== h) {
      this.target?.dispose();
      const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture });
      this.size.set(w, h);
      u.tScene.value = this.target.texture;
      u.tDepth.value = depthTexture;
    }
    const mask = camera.layers.mask, prev = gl.getRenderTarget();
    camera.layers.set(0);
    this.mesh.visible = false;
    gl.setRenderTarget(this.target);
    gl.clear();
    gl.render(scene, camera);
    gl.setRenderTarget(prev);
    this.mesh.visible = true;
    camera.layers.mask = mask;
  }

  dispose() {
    this.target?.dispose();
    this.bed.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
