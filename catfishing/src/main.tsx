import { createRoot } from 'react-dom/client';
import { App, Guard } from './App';
import { useGame } from './store/game';
import { useSettings } from './store/settings';
import { audio } from './systems/audio/audio';
import './styles/tokens.css';
import './styles/app.css';

// `?test` exposes the stores to the browser tests. It cannot change how anyone is picked.
if (new URLSearchParams(location.search).has('test')) Object.assign(window, { __game: useGame, __settings: useSettings, __audio: audio });
createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>);
