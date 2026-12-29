import { useState } from 'react';
import { useGame } from '../../store/game';
import { useSettings, type Channel } from '../../store/settings';
import { audio } from '../../systems/audio/audio';
import manifest from '../../../asset-manifest.json';
import { Segmented, Switch } from './controls';
import { Confirm, Dialog } from './Dialog';
import { Icon } from './Icon';

const CH: readonly (readonly [Channel, string])[] = [['ambience', 'Ambience'], ['music', 'Music'], ['effects', 'Effects']];
function Volume() {
  const s = useSettings();
  return (
    <div className="setting">
      <h3>Sound</h3>
      <Switch title="Mute everything" checked={s.muted} onChange={(muted) => s.set({ muted })} />
      {CH.map(([c, label]) => {
        const off = s.channelMuted[c], pct = Math.round(s.volume[c] * 100);
        return (
          <div className="volume" key={c}>
            <span>{label}</span>
            <input type="range" min={0} max={100} value={pct} disabled={s.muted} aria-label={`${label} volume`} style={{ '--v': `${off ? 0 : pct}%` } as React.CSSProperties} onChange={(e) => s.setVolume(c, Number(e.target.value) / 100)} onPointerUp={() => audio.preview(c)} onKeyUp={() => audio.preview(c)} />
            <output className="num small soft">{off ? 0 : pct}%</output>
            <button className="btn icon compact" disabled={s.muted} onClick={() => s.toggleChannel(c)} aria-pressed={off} aria-label={off ? `Turn ${label.toLowerCase()} on` : `Mute ${label.toLowerCase()}`}><Icon name={off || !pct ? 'mute' : 'sound'} /></button>
          </div>
        );
      })}
    </div>
  );
}
function Settings({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  return (
    <Dialog title="Settings" onClose={onClose}>
      <Volume />
      <hr className="divider" />
      <div className="setting"><h3>Graphics</h3><Segmented label="Graphics quality" value={s.quality} onChange={(quality) => s.set({ quality })} options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]} /><p className="soft small">Low suits older phones and laptops. High adds denser fur, plants and softer shading.</p></div>
      <div className="setting"><h3>Pace</h3><Segmented label="Pace" value={s.pace} onChange={(pace) => s.set({ pace })} options={[['cinematic', 'Cinematic'], ['brisk', 'Brisk']]} /><p className="soft small">Brisk shortens the build-up before each catch, which helps with long lists.</p></div>
      <div><Switch title="Name labels on fish" checked={s.labels} onChange={(labels) => s.set({ labels })} /><Switch title="Calm camera" checked={s.reducedMotion} onChange={(reducedMotion) => s.set({ reducedMotion })}>Keeps to slow, wide views and skips close-ups and interface motion.</Switch></div>
    </Dialog>
  );
}
function Help({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How to play" onClose={onClose}>
      <ol className="steps">
        <li><span>Add the people taking part. Each one becomes a single fish in the creek.</span></li>
        <li><span>Pick people one by one, or sort everyone into groups.</span></li>
        <li><span>Choose your cat. Oyen is quick and clumsy, Hitam waits and rarely misses, Puteh would rather splash.</span></li>
        <li><span>Watch the hunt. The name on the caught fish is the person chosen.</span></li>
      </ol>
      <p className="hint">If a fish gets away, nobody is picked and the cat tries another one.</p>
      <p className="soft small">Every pick is a fair random draw made before the cat moves. The cat’s character changes how a hunt looks and how often a fish escapes, never who is chosen. Names stay in this browser tab and are not sent anywhere.</p>
      <p className="soft small">Press Escape during a game to pause.</p>
    </Dialog>
  );
}
function Credits({ onClose }: { onClose: () => void }) {
  const need = manifest.assets.filter((a) => a.credit), free = manifest.assets.filter((a) => a.licence.startsWith('CC0') && a.kind === 'audio');
  return (
    <Dialog title="Credits and licences" onClose={onClose}>
      <p className="soft small">Models used under Creative Commons Attribution 4.0, changed for this game.</p>
      <ul className="credits-list">{need.map((a) => <li key={a.id}><b>{a.title}</b> by {a.author}<br /><a href={a.source ?? undefined} target="_blank" rel="noreferrer">{(a.source ?? '').replace('https://', '').slice(0, 44)}…</a><br /><span className="soft">{a.licence}. {a.changes}</span></li>)}</ul>
      <p className="soft small">Rocks, plants, wood, ground textures and forest light: <a style={{ color: 'var(--teal)' }} href="https://polyhaven.com" target="_blank" rel="noreferrer">Poly Haven</a> (CC0). Recorded sounds, all CC0 from Freesound: {[...new Set(free.map((a) => a.author))].join(', ')}. Typefaces Manrope and Fraunces: SIL Open Font License 1.1.</p>
    </Dialog>
  );
}
function Pause({ onClose }: { onClose: () => void }) {
  const { open, finish, quit, session } = useGame(), [leave, setLeave] = useState(false);
  if (leave) return <Confirm title="Leave this game?" text={session?.picks.length ? 'The picks so far stay available under Last results on the menu.' : 'Nobody has been picked yet, so there is nothing to keep.'} action="Leave" onNo={() => setLeave(false)} onYes={quit} />;
  return (
    <Dialog title="Paused" onClose={onClose} narrow>
      <div className="stack" style={{ gap: 12 }}>
        <button className="btn primary big" onClick={onClose}>Resume</button>
        <button className="btn" onClick={() => open('settings')}>Settings</button>
        <button className="btn" onClick={() => open('help')}>How to play</button>
        <button className="btn" onClick={finish} disabled={session?.mode === 'individual' && !session.picks.length}>{session?.mode === 'groups' ? 'Show all groups' : 'Finish and see results'}</button>
        <button className="btn quiet" onClick={() => setLeave(true)}>Back to menu</button>
      </div>
    </Dialog>
  );
}
export function Overlays() {
  const { overlay, open, screen } = useGame();
  // Settings and help opened from a paused game lead back to the pause menu.
  const back = () => open(screen === 'game' && overlay !== 'pause' ? 'pause' : null);
  if (overlay === 'settings') return <Settings onClose={back} />;
  if (overlay === 'help') return <Help onClose={back} />;
  if (overlay === 'credits') return <Credits onClose={() => open(null)} />;
  if (overlay === 'pause') return <Pause onClose={() => open(null)} />;
  return null;
}
