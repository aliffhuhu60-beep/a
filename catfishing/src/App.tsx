import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { loadCreek } from './components/environment/assets';
import { buildNoiseTexture } from './components/environment/sunFx';
import { loadFish } from './components/fish/FishSchool';
import { GameWorld } from './components/game/GameWorld';
import { Stage } from './components/game/Stage';
import { Overlays } from './components/ui/Overlays';
import { CatSelection } from './components/ui/screens/CatSelection';
import { Hud } from './components/ui/screens/Hud';
import { MainMenu } from './components/ui/screens/MainMenu';
import { PlayerSetup } from './components/ui/screens/PlayerSetup';
import { FinalResults, GroupResults } from './components/ui/screens/Results';
import { useGame } from './store/game';
import { useSettings } from './store/settings';
import { audio } from './systems/audio/audio';
import { CAT_IDS } from './components/characters/catalog';
import { Progress } from './utils/loader';

type Boot = { state: 'loading'; ratio: number; label: string } | { state: 'ready' } | { state: 'error'; title: string; text: string };
const hasWebGL = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

export class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() { return this.state.broken ? <Problem title="Something went wrong" text="Your names are kept in this tab. Reloading usually fixes it." onRetry={() => location.reload()} action="Reload" /> : this.props.children; }
}
function Problem({ title, text, onRetry, action }: { title: string; text: string; onRetry?: () => void; action?: string }) {
  return <div className="loading"><section className="error-box stack" role="alert"><h2>{title}</h2><p className="soft">{text}</p>{onRetry && <button className="btn primary" onClick={onRetry}>{action}</button>}</section></div>;
}

export function App() {
  const [boot, setBoot] = useState<Boot>({ state: 'loading', ratio: 0, label: '' }), [world, setWorld] = useState<GameWorld | null>(null), [drawn, setDrawn] = useState(false), [catLoading, setCatLoading] = useState(false), [run, setRun] = useState(0);
  const tags = useRef<HTMLDivElement>(null);
  const screen = useGame((s) => s.screen), overlay = useGame((s) => s.overlay), cat = useGame((s) => s.cat), calm = useSettings((s) => s.reducedMotion);

  useEffect(() => {
    let dead = false, made: GameWorld | null = null;
    if (!hasWebGL()) { setBoot({ state: 'error', title: 'This browser cannot show the creek', text: 'Catfishing needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is turned on.' }); return; }
    setDrawn(false);
    setBoot({ state: 'loading', ratio: 0, label: 'the creek' });
    const p = new Progress((ratio, label) => { if (!dead) setBoot((b) => (b.state === 'loading' ? { state: 'loading', ratio: Math.max(b.ratio, ratio), label } : b)); });
    (async () => {
      try {
        const low = useSettings.getState().quality === 'low';
        const [creek, fish] = await Promise.all([loadCreek(p, low), loadFish(p)]);
        if (dead) return;
        await new Promise((r) => setTimeout(r, 30));
        buildNoiseTexture();
        made = new GameWorld(creek, fish, tags.current!);
        made.onSound = (cue, s, who) => audio.cue(cue, s, who);
        made.setQuality(useSettings.getState().quality);
        await p.track('your cat', made.loadCat(useGame.getState().cat));
        if (dead) { made.dispose(); return; }
        setWorld(made);
        setBoot({ state: 'ready' });
        // The other two cats arrive quietly, so choosing between them is instant.
        for (const id of CAT_IDS) if (!dead) await made.loadCat(id).catch(() => {});
      } catch (e) {
        console.error(e);
        if (!dead) setBoot({ state: 'error', title: 'The creek could not be loaded', text: `${e instanceof Error ? e.message : 'A file is missing'}. Check your connection and try again.` });
      }
    })();
    return () => { dead = true; setWorld(null); setTimeout(() => made?.dispose(), 0); };
  }, [run]);

  useEffect(() => {
    if (!world) return;
    let on = true;
    setCatLoading(true);
    world.loadCat(cat).catch(() => {}).finally(() => { if (on) setCatLoading(false); });
    return () => { on = false; };
  }, [world, cat]);
  useEffect(() => {
    const go = (e: Event) => { audio.unlock(); if (e.type === 'click' && (e.target as Element).closest?.('button, .seg label, .cat-card, .switch')) audio.tap(); };
    for (const t of ['pointerdown', 'keydown', 'click']) addEventListener(t, go);
    return () => { for (const t of ['pointerdown', 'keydown', 'click']) removeEventListener(t, go); };
  }, []);
  useEffect(() => audio.setPaused(overlay === 'pause'), [overlay]);
  const lost = useCallback(() => setBoot({ state: 'error', title: 'The graphics were interrupted', text: 'The browser took the graphics card back. Your names and results are safe. Reload the creek to go on.' }), []);
  const onFrame = useCallback(() => setDrawn(true), []);
  const ready = boot.state === 'ready' && world;

  return (
    <MotionConfig reducedMotion={calm ? 'always' : 'user'}>
      <div className={calm ? 'app calm' : 'app'}>
        {ready && <Stage key={run} world={world} onFrame={onFrame} onLost={lost} />}
        <div className="fish-tags" ref={tags} aria-hidden />
        {ready && drawn && (
          <>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={screen} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.24 }}>
                {screen === 'menu' && <MainMenu />}
                {screen === 'setup' && <PlayerSetup />}
                {screen === 'cats' && <CatSelection loading={catLoading} />}
                {screen === 'game' && <Hud />}
                {screen === 'groups' && <GroupResults />}
                {screen === 'results' && <FinalResults />}
              </motion.div>
            </AnimatePresence>
            <Overlays />
          </>
        )}
        <AnimatePresence>
          {boot.state !== 'error' && !(ready && drawn) && (
            <motion.div className="loading" key="loading" exit={{ opacity: 0 }} transition={{ duration: 0.7 }}>
              <h1>Catfishing</h1>
              <div className="bar" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={boot.state === 'ready' ? 100 : Math.round(boot.ratio * 100)}><i style={{ width: `${boot.state === 'ready' ? 100 : boot.ratio * 100}%` }} /></div>
              <p className="soft small" style={{ minHeight: 21 }}>{boot.state === 'loading' && boot.ratio < 1 ? `Loading ${boot.label}` : 'Filling the creek'}</p>
            </motion.div>
          )}
        </AnimatePresence>
        {boot.state === 'error' && <Problem title={boot.title} text={boot.text} action="Try again" onRetry={hasWebGL() ? () => setRun((n) => n + 1) : undefined} />}
      </div>
    </MotionConfig>
  );
}
