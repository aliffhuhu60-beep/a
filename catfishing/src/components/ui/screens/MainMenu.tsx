import { useGame } from '../../../store/game';
import { MuteButton, SettingsButton } from '../controls';

export function MainMenu() {
  const { go, open, session } = useGame(), last = session && (session.picks.length > 0 || session.done);
  return (
    <main className="screen menu">
      <div className="shade left" />
      <div className="corner"><MuteButton /><SettingsButton /></div>
      <div className="menu-body" style={{ position: 'relative' }}>
        <h1>Catfishing</h1>
        <p className="subtitle">The Creek Adventure</p>
        <p className="tagline">Every fish has a name. Every catch has a story.</p>
        <nav aria-label="Main menu">
          <button className="btn primary big wide" onClick={() => go('setup')}>Start game</button>
          <button className="btn" onClick={() => open('help')}>How to play</button>
          <button className="btn" onClick={() => open('settings')}>Settings</button>
          {last && <button className="btn wide" onClick={() => go(session.mode === 'groups' ? 'groups' : 'results')}>Last results</button>}
        </nav>
      </div>
      <div className="foot"><button className="link" onClick={() => open('credits')}>Credits and licences</button></div>
    </main>
  );
}
