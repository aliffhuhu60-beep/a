import { useGame } from '../../../store/game';
import { useT } from '../../../i18n';
import { LanguageSwitch, MuteButton, SettingsButton } from '../controls';

export function MainMenu() {
  const t = useT(), { go, open, session } = useGame(), last = session && (session.picks.length > 0 || session.done);
  return (
    <main className="screen menu">
      <div className="shade left" />
      <div className="corner"><MuteButton /><SettingsButton /></div>
      <div className="menu-body" style={{ position: 'relative' }}>
        <h1>Catfishing</h1>
        <p className="subtitle">{t.subtitle}</p>
        <p className="tagline">{t.tagline}</p>
        <nav aria-label={t.menu.nav}>
          <button className="btn primary big wide" onClick={() => go('setup')}>{t.menu.start}</button>
          <button className="btn" onClick={() => open('help')}>{t.menu.help}</button>
          <button className="btn" onClick={() => open('settings')}>{t.menu.settings}</button>
          {last && <button className="btn wide" onClick={() => go(session.mode === 'groups' ? 'groups' : 'results')}>{t.menu.last}</button>}
        </nav>
        <div className="menu-lang"><LanguageSwitch /></div>
      </div>
      <div className="foot"><button className="link" onClick={() => open('credits')}>{t.menu.credits}</button></div>
    </main>
  );
}
