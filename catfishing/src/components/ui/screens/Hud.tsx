import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { FISH_IN_VIEW, isOver, remaining, useGame, type Session } from '../../../store/game';
import { useSettings } from '../../../store/settings';
import { displayNames } from '../../../utils/names';
import { CATS } from '../../characters/catalog';
import { SPECIES } from '../../fish/species';
import { MuteButton, plural } from '../controls';
import { Confirm } from '../Dialog';
import { Icon } from '../Icon';

function useCaption(): string {
  const { beat, target, cat, session, phase } = useGame(), c = CATS[cat].name;
  if (!session || phase === 'reveal' || phase === 'error') return '';
  const fish = target ? `${displayNames(session.people).get(target)}’s fish` : 'a fish';
  switch (beat) {
    case 'approach': return `${c} has noticed ${fish}`;
    case 'observe': return `${c} is watching ${fish}`;
    case 'stalk': return `${c} is getting ready`;
    case 'strike': return `${c} goes for it`;
    case 'missed': return 'It got away. Nobody is picked.';
    case 'swim': return `${c} went for a swim. No harm done.`;
    case 'caught': return 'Caught one!';
    default: return `${c} is looking over the creek`;
  }
}

function Progress({ session }: { session: Session }) {
  const cat = useGame((s) => s.cat), quality = useSettings((s) => s.quality), n = session.picks.length, total = session.people.length, open = remaining(session).length, shown = Math.min(open, FISH_IN_VIEW[quality]);
  const text = session.noRepeat ? `${n} of ${total} ${session.mode === 'groups' ? 'placed' : 'picked'}` : `${plural(n, 'catch', 'catches')} so far`;
  return (
    <div className="panel hud-card">
      <b>{CATS[cat].name}</b>
      <div className="small num" data-testid="progress">{text}</div>
      {session.noRepeat && <div className="bar" role="progressbar" aria-label="People picked" aria-valuemin={0} aria-valuemax={total} aria-valuenow={n}><i style={{ width: `${(100 * n) / total}%` }} /></div>}
      {open > shown && <div className="small soft" style={{ marginTop: 6 }}>{shown} of {open} fish in view</div>}
    </div>
  );
}

function Reveal({ session }: { session: Session }) {
  const { lastPick, cat, species, nextRound, finish } = useGame(), h = useRef<HTMLHeadingElement>(null);
  useEffect(() => h.current?.focus(), []);
  if (!lastPick) return null;
  const id = lastPick.participantId, name = displayNames(session.people).get(id) ?? '', over = isOver(session), group = session.groups.find((g) => g.memberIds.includes(id));
  const size = name.length > 34 ? 28 : name.length > 20 ? 34 : name.length > 11 ? 44 : 56;
  return (
    <motion.div className="reveal" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.42, ease: 'easeOut' }}>
      <section className="panel" aria-live="polite">
        <p className="meta">{CATS[cat].name} caught {SPECIES[species[id] ?? 'koi'].label === 'Silver freshwater fish' ? 'a silver fish' : `a ${SPECIES[species[id] ?? 'koi'].label.toLowerCase()}`} named</p>
        <h2 className="name" style={{ fontSize: size }} ref={h} tabIndex={-1} data-testid="winner" data-id={id}>{name}</h2>
        <p className="meta">{group ? `Joins ${group.name}` : session.noRepeat ? `Pick ${lastPick.order} of ${session.people.length}` : `Catch ${lastPick.order}`}</p>
        <div className="actions">
          {over ? <button className="btn primary big" onClick={finish}>{session.mode === 'groups' ? 'See the groups' : 'See the results'}</button> : <button className="btn primary big" onClick={nextRound}>Continue</button>}
          {!over && <button className="btn" onClick={finish}>{session.mode === 'groups' ? 'Show all groups now' : 'Finish here'}</button>}
        </div>
      </section>
    </motion.div>
  );
}

export function Hud() {
  const { session, open, phase, error, retry, quit, finish } = useGame(), caption = useCaption(), [ending, setEnding] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); open('pause'); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [open]);
  if (!session) return null;
  return (
    <main>
      <div className="hud">
        <div className="hud-top">
          <Progress session={session} />
          <div className="row">
            {session.mode === 'groups' && phase === 'hunt' && <button className="btn" onClick={() => setEnding(true)}>Show all groups</button>}
            <MuteButton />
            <button className="btn icon" onClick={() => open('pause')} aria-label="Pause" title="Pause"><Icon name="pause" /></button>
          </div>
        </div>
        {caption && phase === 'hunt' && <p className="caption" data-testid="caption">{caption}</p>}
      </div>
      {/* Announced for screen readers without repeating every camera change. */}
      <p className="sr" role="status">{caption}</p>
      {phase === 'reveal' && <Reveal session={session} />}
      {phase === 'error' && (
        <div className="reveal"><section className="panel error-box" role="alert"><h2>The creek needs a moment</h2><p className="soft" style={{ marginTop: 12 }}>{error}</p><div className="actions"><button className="btn primary" onClick={retry}>Try again</button><button className="btn" onClick={quit}>Back to menu</button></div></section></div>
      )}
      {ending && <Confirm title="Show all groups now?" text="The groups are already drawn. This skips the remaining catches and shows everyone’s place." action="Show groups" onNo={() => setEnding(false)} onYes={finish} />}
    </main>
  );
}
