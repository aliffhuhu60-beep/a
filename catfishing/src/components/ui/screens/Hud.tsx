import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { FISH_IN_VIEW, isOver, remaining, useGame, type Session } from '../../../store/game';
import { useSettings } from '../../../store/settings';
import { displayNames } from '../../../utils/names';
import { CATS } from '../../characters/catalog';
import { groupLabel, useT } from '../../../i18n';
import { MuteButton } from '../controls';
import { Confirm } from '../Dialog';
import { Icon } from '../Icon';

function useCaption(): string {
  const t = useT(), { beat, target, cat, session, phase } = useGame(), c = CATS[cat].name;
  if (!session || phase === 'reveal' || phase === 'error') return '';
  const fish = target ? t.hud.fishOf(displayNames(session.people).get(target) ?? '') : t.hud.aFish;
  switch (beat) {
    case 'approach': return t.hud.approach(c, fish);
    case 'observe': return t.hud.observe(c, fish);
    case 'stalk': return t.hud.stalk(c);
    case 'strike': return t.hud.strike(c);
    case 'missed': return t.hud.missed;
    case 'swim': return t.hud.swim(c);
    case 'caught': return t.hud.caught;
    default: return t.hud.idle(c);
  }
}

function Progress({ session }: { session: Session }) {
  const t = useT(), cat = useGame((s) => s.cat), quality = useSettings((s) => s.quality), n = session.picks.length, total = session.people.length, open = remaining(session).length, shown = Math.min(open, FISH_IN_VIEW[quality]);
  const text = session.noRepeat ? (session.mode === 'groups' ? t.hud.placed : t.hud.picked)(n, total) : t.hud.soFar(n);
  return (
    <div className="panel hud-card">
      <b>{CATS[cat].name}</b>
      <div className="small num" data-testid="progress">{text}</div>
      {session.noRepeat && <div className="bar" role="progressbar" aria-label={t.hud.progress} aria-valuemin={0} aria-valuemax={total} aria-valuenow={n}><i style={{ width: `${(100 * n) / total}%` }} /></div>}
      {open > shown && <div className="small soft" style={{ marginTop: 6 }}>{t.hud.inView(shown, open)}</div>}
    </div>
  );
}

function Reveal({ session }: { session: Session }) {
  const t = useT(), { lastPick, cat, species, nextRound, finish } = useGame(), h = useRef<HTMLHeadingElement>(null);
  useEffect(() => h.current?.focus(), []);
  if (!lastPick) return null;
  const id = lastPick.participantId, name = displayNames(session.people).get(id) ?? '', over = isOver(session), group = session.groups.find((g) => g.memberIds.includes(id));
  const size = name.length > 34 ? 28 : name.length > 20 ? 34 : name.length > 11 ? 44 : 56;
  return (
    <motion.div className="reveal" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.42, ease: 'easeOut' }}>
      <section className="panel" aria-live="polite">
        <p className="meta">{t.reveal.caught(CATS[cat].name, t.species[species[id] ?? 'koi'])}</p>
        <h2 className="name" style={{ fontSize: size }} ref={h} tabIndex={-1} data-testid="winner" data-id={id}>{name}</h2>
        <p className="meta">{group ? t.reveal.joins(groupLabel(group.name, t)) : session.noRepeat ? t.reveal.pick(lastPick.order, session.people.length) : t.reveal.catch(lastPick.order)}</p>
        <div className="actions">
          {over ? <button className="btn primary big" onClick={finish}>{session.mode === 'groups' ? t.reveal.seeGroups : t.reveal.seeResults}</button> : <button className="btn primary big" onClick={nextRound}>{t.reveal.next}</button>}
          {!over && <button className="btn" onClick={finish}>{session.mode === 'groups' ? t.reveal.showGroups : t.reveal.finish}</button>}
        </div>
      </section>
    </motion.div>
  );
}

export function Hud() {
  const t = useT(), { session, open, phase, error, retry, quit, finish } = useGame(), caption = useCaption(), [ending, setEnding] = useState(false);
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
            {session.mode === 'groups' && phase === 'hunt' && <button className="btn" onClick={() => setEnding(true)}>{t.hud.showAll}</button>}
            <MuteButton />
            <button className="btn icon" onClick={() => open('pause')} aria-label={t.hud.pause} title={t.hud.pause}><Icon name="pause" /></button>
          </div>
        </div>
        {caption && phase === 'hunt' && <p className="caption" data-testid="caption">{caption}</p>}
      </div>
      {/* Announced for screen readers without repeating every camera change. */}
      <p className="sr" role="status">{caption}</p>
      {phase === 'reveal' && <Reveal session={session} />}
      {phase === 'error' && (
        <div className="reveal"><section className="panel error-box" role="alert"><h2>{t.hud.errorTitle}</h2><p className="soft" style={{ marginTop: 12 }}>{error}</p><div className="actions"><button className="btn primary" onClick={retry}>{t.common.retry}</button><button className="btn" onClick={quit}>{t.common.backMenu}</button></div></section></div>
      )}
      {ending && <Confirm title={t.hud.showTitle} text={t.hud.showText} action={t.hud.showYes} onNo={() => setEnding(false)} onYes={finish} />}
    </main>
  );
}
