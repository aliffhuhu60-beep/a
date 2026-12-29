import { useEffect, useState } from 'react';
import { useGame } from '../../store/game';
import { useSettings, type Channel } from '../../store/settings';
import { audio } from '../../systems/audio/audio';
import manifest from '../../../asset-manifest.json';
import { useT } from '../../i18n';
import { LanguageSwitch, Segmented, Switch } from './controls';
import { Confirm, Dialog } from './Dialog';
import { Icon } from './Icon';

const CH: readonly Channel[] = ['ambience', 'music', 'effects'];
function Volume() {
  const s = useSettings(), t = useT();
  return (
    <div className="setting">
      <h3>{t.settings.sound}</h3>
      <Switch title={t.settings.muteAll} checked={s.muted} onChange={(muted) => s.set({ muted })} />
      {CH.map((c) => {
        const label = t.settings[c], off = s.channelMuted[c], pct = Math.round(s.volume[c] * 100);
        return (
          <div className="volume" key={c}>
            <span>{label}</span>
            <input type="range" min={0} max={100} value={pct} disabled={s.muted} aria-label={t.settings.volume(label)} style={{ '--v': `${off ? 0 : pct}%` } as React.CSSProperties} onChange={(e) => s.setVolume(c, Number(e.target.value) / 100)} onPointerUp={() => audio.preview(c)} onKeyUp={() => audio.preview(c)} />
            <output className="num small soft">{off ? 0 : pct}%</output>
            <button className="btn icon compact" disabled={s.muted} onClick={() => s.toggleChannel(c)} aria-pressed={off} aria-label={off ? t.settings.on(label) : t.settings.off(label)}><Icon name={off || !pct ? 'mute' : 'sound'} /></button>
          </div>
        );
      })}
    </div>
  );
}
function Settings({ onClose }: { onClose: () => void }) {
  const s = useSettings(), t = useT();
  return (
    <Dialog title={t.settings.title} onClose={onClose}>
      <div className="setting"><h3>{t.language}</h3><LanguageSwitch /></div>
      <hr className="divider" />
      <Volume />
      <hr className="divider" />
      <div className="setting"><h3>{t.settings.graphics}</h3><Segmented label={t.settings.graphics} value={s.quality} onChange={(quality) => s.set({ quality })} options={[['low', t.settings.low], ['medium', t.settings.medium], ['high', t.settings.high]]} /><p className="soft small">{t.settings.graphicsText}</p></div>
      <div className="setting"><h3>{t.settings.pace}</h3><Segmented label={t.settings.pace} value={s.pace} onChange={(pace) => s.set({ pace })} options={[['cinematic', t.settings.cinematic], ['brisk', t.settings.brisk]]} /><p className="soft small">{t.settings.paceText}</p></div>
      <div><Switch title={t.settings.labels} checked={s.labels} onChange={(labels) => s.set({ labels })} /><Switch title={t.settings.calm} checked={s.reducedMotion} onChange={(reducedMotion) => s.set({ reducedMotion })}>{t.settings.calmText}</Switch></div>
    </Dialog>
  );
}
function Help({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <Dialog title={t.help.title} onClose={onClose}>
      <ol className="steps">{t.help.steps.map((x) => <li key={x}><span>{x}</span></li>)}</ol>
      <p className="hint">{t.help.miss}</p>
      <p className="soft small">{t.help.fair}</p>
      <p className="soft small">{t.help.esc}</p>
    </Dialog>
  );
}
function Credits({ onClose }: { onClose: () => void }) {
  const t = useT(), need = manifest.assets.filter((a) => a.credit), free = manifest.assets.filter((a) => a.licence.startsWith('CC0') && a.kind === 'audio');
  return (
    <Dialog title={t.credits.title} onClose={onClose}>
      <p className="soft small">{t.credits.intro}</p>
      <ul className="credits-list">{need.map((a) => <li key={a.id}><b>{a.title}</b> {t.credits.by} {a.author}<br /><a href={a.source ?? undefined} target="_blank" rel="noreferrer">{(a.source ?? '').replace('https://', '').slice(0, 44)}…</a><br /><span className="soft">{a.licence}. {t.credits.changes[a.id]}</span></li>)}</ul>
      <p className="soft small">{t.credits.nature} <a style={{ color: 'var(--teal)' }} href="https://polyhaven.com" target="_blank" rel="noreferrer">Poly Haven</a> (CC0). {t.credits.sounds} {[...new Set(free.map((a) => a.author))].join(', ')}. {t.credits.fonts}</p>
    </Dialog>
  );
}
function Pause({ onClose }: { onClose: () => void }) {
  const t = useT(), { open, finish, quit, session } = useGame(), [leave, setLeave] = useState(false);
  if (leave) return <Confirm title={t.pause.leaveTitle} text={session?.picks.length ? t.pause.leaveSome : t.pause.leaveNone} action={t.pause.leaveYes} onNo={() => setLeave(false)} onYes={quit} />;
  return (
    <Dialog title={t.pause.title} onClose={onClose} narrow>
      <div className="stack" style={{ gap: 12 }}>
        <button className="btn primary big" onClick={onClose}>{t.pause.resume}</button>
        <button className="btn" onClick={() => open('settings')}>{t.menu.settings}</button>
        <button className="btn" onClick={() => open('help')}>{t.menu.help}</button>
        <button className="btn" onClick={finish} disabled={session?.mode === 'individual' && !session.picks.length}>{session?.mode === 'groups' ? t.pause.groups : t.pause.finish}</button>
        <button className="btn quiet" onClick={() => setLeave(true)}>{t.pause.leave}</button>
      </div>
    </Dialog>
  );
}
export function Overlays() {
  const { overlay, open, screen } = useGame();
  useEffect(() => {
    if (screen !== 'game') return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); open('pause'); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [open, screen]);
  // Settings and help opened from a paused game lead back to the pause menu.
  const back = () => open(screen === 'game' && overlay !== 'pause' ? 'pause' : null);
  if (overlay === 'settings') return <Settings onClose={back} />;
  if (overlay === 'help') return <Help onClose={back} />;
  if (overlay === 'credits') return <Credits onClose={() => open(null)} />;
  if (overlay === 'pause') return <Pause onClose={() => open(null)} />;
  return null;
}
