import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useSettings } from '../../store/settings';
import type { Quality } from '../../types';
import type { GameWorld } from './GameWorld';
import { guardBloom, guardMaterials } from './safeColor';

guardMaterials();

/** `?test=film`: time only moves when a test asks for it, so slow software rendering can show any moment. */
interface Film { __film?: { pending: number; gl: THREE.WebGLRenderer; run: (seconds: number, draw?: boolean) => void } }

const DPR: Record<Quality, number> = { low: 1, medium: 1.35, high: 1.75 };

/** Lowers resolution, never the rules, when a device cannot keep up; raises it again when it can. */
function useResolution(quality: Quality, locked: boolean) {
  const setDpr = useThree((s) => s.setDpr), clock = useRef({ t: 0, n: 0, k: 1, settle: 2 });
  useEffect(() => { clock.current = { t: 0, n: 0, k: 1, settle: 2 }; setDpr(Math.min(devicePixelRatio || 1, DPR[quality])); }, [quality, setDpr]);
  return (dt: number) => {
    const c = clock.current;
    if (locked || document.hidden || dt > 0.5) return;
    if (c.settle > 0) { c.settle -= dt; return; }
    c.t += dt; c.n++;
    if (c.t < 1.5) return;
    const fps = c.n / c.t, k = fps < 27 ? Math.max(0.5, c.k * 0.82) : fps > 55 && c.k < 1 ? Math.min(1, c.k * 1.12) : c.k;
    c.t = c.n = 0;
    if (k !== c.k) { c.k = k; c.settle = 1; setDpr(Math.min(devicePixelRatio || 1, DPR[quality]) * k); }
  };
}

function View({ world, quality, onFrame, locked, warp }: { world: GameWorld; quality: Quality; onFrame: () => void; locked: boolean; warp: () => number }) {
  const { gl, set, size, advance } = useThree(), adapt = useResolution(quality, locked), drawn = useRef(0);
  useLayoutEffect(() => {
    set({ camera: world.camera });
    gl.shadowMap.autoUpdate = false;
  }, [gl, set, world]);
  useLayoutEffect(() => world.setQuality(quality), [quality, world]);
  useEffect(() => {
    if (!locked || new URLSearchParams(location.search).get('test') !== 'film') return;
    const film = { pending: 0, gl, run: (seconds: number, draw = true) => {
      if (draw) { film.pending = seconds; advance(performance.now() / 1000); }
      else for (let i = 0; i < Math.round(seconds * 30); i++) world.update(1 / 30, innerWidth, innerHeight);
    } };
    (window as unknown as Film).__film = film;
    film.run(0.1);
    film.run(0.1);
  }, [advance, gl, locked, world]);
  useFrame((_, dt) => {
    adapt(dt);
    const n = warp();
    const film = (window as unknown as Film).__film?.pending ?? 0;
    if (locked && film) { (window as unknown as Film).__film!.pending = 0; for (let i = 0; i < Math.round(film * 30); i++) world.update(1 / 30, size.width, size.height); }
    else for (let i = 0; i < n; i++) world.update(Math.min(dt, 0.05), size.width, size.height);
    world.water.prepare(gl, world.scene, world.camera);
    gl.shadowMap.needsUpdate = true;
    if (++drawn.current === 2) onFrame();
  }, 0);
  return null;
}

export function Stage({ world, onFrame, onLost }: { world: GameWorld; onFrame: () => void; onLost: () => void }) {
  const quality = useSettings((s) => s.quality), [test] = useState(() => new URLSearchParams(location.search).get('test'));
  return (
    <Canvas
      className="stage" scene={world.scene} camera={world.camera} shadows={{ type: THREE.PCFShadowMap }}
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, preserveDrawingBuffer: test !== null }}
      onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost(); })}
      frameloop={test === 'film' ? 'never' : 'always'} aria-hidden
    >
      <View world={world} quality={quality} onFrame={onFrame} locked={test !== null} warp={() => (test !== null ? (window as unknown as { __warp?: number }).__warp ?? 1 : 1)} />
      {quality !== 'low' && <Post high={quality === 'high'} />}
    </Canvas>
  );
}

function Post({ high }: { high: boolean }) {
  const common = [
    <Bloom key="b" ref={guardBloom} intensity={0.28} luminanceThreshold={1.1} luminanceSmoothing={0.3} mipmapBlur />,
    <HueSaturation key="h" saturation={0.04} />,
    <BrightnessContrast key="c" brightness={0.0} contrast={0.06} />,
    <Vignette key="v" offset={0.32} darkness={0.42} />,
    <ToneMapping key="t" mode={ToneMappingMode.ACES_FILMIC} />,
  ];
  // Multisampling must stay on: fur and leaves use alpha-to-coverage.
  return high
    ? <EffectComposer multisampling={4} enableNormalPass={false}>{[<N8AO key="ao" aoRadius={0.22} intensity={1.6} distanceFalloff={0.6} halfRes quality="performance" />, ...common]}</EffectComposer>
    : <EffectComposer multisampling={4} enableNormalPass={false}>{common}</EffectComposer>;
}
