import type { BloomEffect } from 'postprocessing';
import * as THREE from 'three';

/**
 * Some graphics chips turn an edge case in a shader into "not a number" or infinity. One such pixel is
 * invisible by itself, but bloom blurs it over the whole picture and everything turns white. So every
 * material checks its colour before it is written, and bloom checks again before it blurs.
 */
const BRIGHTEST = '64.0';
const GUARD = /* glsl */ `
  // Read as bits: compilers may remove an ordinary NaN test.
  if (any(equal(floatBitsToUint(gl_FragColor) & uvec4(0x7f800000u), uvec4(0x7f800000u)))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  gl_FragColor = vec4(clamp(gl_FragColor.rgb, 0.0, ${BRIGHTEST}), clamp(gl_FragColor.a, 0.0, 1.0));
`;

/** Every material in the game includes this chunk last. Call before anything is drawn. */
export function guardMaterials() {
  if (!THREE.ShaderChunk.tonemapping_fragment.includes('floatBitsToUint')) THREE.ShaderChunk.tonemapping_fragment = GUARD + THREE.ShaderChunk.tonemapping_fragment;
}

export function guardBloom(bloom: BloomEffect | null) {
  const m = bloom?.luminancePass.fullscreenMaterial as THREE.ShaderMaterial | undefined;
  if (!m || m.fragmentShader.includes('floatBitsToUint')) return;
  const end = m.fragmentShader.lastIndexOf('}');
  m.fragmentShader = m.fragmentShader.slice(0, end) + GUARD + m.fragmentShader.slice(end);
  m.needsUpdate = true;
}
