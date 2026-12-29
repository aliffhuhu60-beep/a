import { useEffect, useMemo, useState } from 'react';
import { useGame, type Session } from '../../../store/game';
import { genderCounts, type Group } from '../../../systems/groups/groups';
import { copyText, download, groupsCsv, groupsText, picksCsv, picksText } from '../../../utils/export';
import { displayNames } from '../../../utils/names';
import { CATS } from '../../characters/catalog';
import { groupLabel, useT } from '../../../i18n';
import { Confirm } from '../Dialog';
import { Icon } from '../Icon';

const COLOUR = { male: 'var(--teal)', female: 'var(--amber)', unspecified: 'var(--moss)' } as const;
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

function useToast(): [string, (m: string) => void] {
  const [m, set] = useState('');
  useEffect(() => { if (!m) return; const t = setTimeout(() => set(''), 2600); return () => clearTimeout(t); }, [m]);
  return [m, set];
}
function Share({ session, say }: { session: Session; say: (m: string) => void }) {
  const t = useT(), groups = session.mode === 'groups';
  return (
    <>
      <button className="btn" onClick={async () => say((await copyText(groups ? groupsText(session.groups, session.people, t) : picksText(session.picks, session.people, t))) ? t.results.copied : t.results.copyFailed)}><Icon name="copy" />{t.results.copy}</button>
      <button className="btn" onClick={async () => { const ok = await download(`catfishing-${groups ? t.file.groupsFile : t.file.picksFile}-${stamp()}.csv`, groups ? groupsCsv(session.groups, session.people, t) : picksCsv(session.picks, session.people, t)); say(ok ? t.results.saved : t.results.notSaved); }}><Icon name="download" />{t.results.export}</button>
    </>
  );
}
function Leave() {
  const t = useT(), { go, start, quit } = useGame(), [again, setAgain] = useState(false);
  return (
    <>
      <button className="btn primary" onClick={() => setAgain(true)}><Icon name="again" />{t.results.again}</button>
      <button className="btn" onClick={() => { quit(); go('menu'); }}><Icon name="home" />{t.results.menu}</button>
      {again && <Confirm title={t.results.againTitle} text={t.results.againText} action={t.results.again} onNo={() => setAgain(false)} onYes={() => { setAgain(false); if (!start()) go('setup'); }} />}
    </>
  );
}
const None = () => { const t = useT(), go = useGame((s) => s.go); return <main className="screen"><div className="shade full" /><div className="results panel stack" style={{ position: 'relative' }}><h2>{t.results.noneTitle}</h2><p className="soft">{t.results.noneText}</p><button className="btn primary" onClick={() => go('menu')}>{t.common.backMenu}</button></div></main>; };

function GroupCard({ g, session, editing }: { g: Group; session: Session; editing: boolean }) {
  const t = useT(), title = groupLabel(g.name, t), { move, renameGroup } = useGame(), names = displayNames(session.people), c = genderCounts(g, session.people), by = new Map(session.people.map((p) => [p.id, p.gender])), gendered = session.people.some((p) => p.gender !== 'unspecified');
  const [name, setName] = useState(title);
  useEffect(() => setName(title), [title]);
  const rename = () => { if (name.trim() && name !== title) renameGroup(g.id, name); else setName(title); };
  return (
    <section className="panel group" aria-label={title}>
      <div className="panel-head">
        {editing ? <input className="field compact name-field" value={name} maxLength={40} aria-label={t.results.nameOf(title)} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> : <h3 className="grow">{title}</h3>}
        <span className="count num">{t.people(g.memberIds.length)}</span>
      </div>
      {gendered && g.memberIds.length > 0 && (
        <>
          <div className="split" aria-hidden>{(['female', 'male', 'unspecified'] as const).map((k) => c[k] > 0 && <i key={k} style={{ flex: c[k], background: COLOUR[k] }} />)}</div>
          <div className="key">{(['female', 'male', 'unspecified'] as const).map((k) => c[k] > 0 && <span key={k} style={{ '--c': COLOUR[k] } as React.CSSProperties}>{t.genderCount[k](c[k])}</span>)}</div>
        </>
      )}
      {g.memberIds.length ? (
        <ul className="members">{g.memberIds.map((id) => (
          <li key={id} data-id={id}><span className="grow">{names.get(id)}</span>
            {editing ? <select className="field compact" aria-label={t.results.move(names.get(id) ?? '')} value={g.id} onChange={(e) => move(id, e.target.value)}>{session.groups.map((o) => <option key={o.id} value={o.id}>{groupLabel(o.name, t)}</option>)}</select> : gendered && <span className="g">{t.gender[by.get(id) ?? 'unspecified']}</span>}
          </li>))}
        </ul>
      ) : <p className="soft small">{t.results.emptyGroup}</p>}
    </section>
  );
}

export function GroupResults() {
  const t = useT(), { session, regroup, go, groupSettings } = useGame(), [editing, setEditing] = useState(false), [ask, setAsk] = useState(false), [toast, say] = useToast();
  if (!session?.done || session.mode !== 'groups') return <None />;
  return (
    <main className="screen">
      <div className="shade full" style={{ position: 'fixed' }} />
      <div className="results" style={{ position: 'relative' }}>
        <div className="screen-head wrap"><h2>{t.results.groupsTitle}</h2><span className="soft">{t.results.summary(session.people.length, session.groups.length)}</span></div>
        <div className="toolbar">
          <button className={editing ? 'btn primary' : 'btn'} aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? t.results.done : t.results.edit}</button>
          <button className="btn" onClick={() => setAsk(true)}><Icon name="shuffle" />{t.results.shuffle}</button>
          <Share session={session} say={say} />
          <button className="btn push" onClick={() => go('results')}>{t.results.final}</button>
        </div>
        <div className="group-grid">{session.groups.map((g) => <GroupCard key={g.id} g={g} session={session} editing={editing} />)}</div>
      </div>
      {ask && <Confirm title={t.results.shuffleTitle} text={t.results.shuffleText(session.groups.length, groupSettings.freshTeams)} action={t.results.shuffleYes} onNo={() => setAsk(false)} onYes={() => { regroup(); setAsk(false); say(t.results.shuffled); }} />}
      {toast && <p className="toast" role="status">{toast}</p>}
    </main>
  );
}

export function FinalResults() {
  const t = useT(), { session, cat, go } = useGame(), [toast, say] = useToast(), names = useMemo(() => displayNames(session?.people ?? []), [session?.people]);
  if (!session || (!session.done && !session.picks.length)) return <None />;
  const groups = session.mode === 'groups', left = session.people.filter((p) => !session.picks.some((k) => k.participantId === p.id));
  const group = (id: string) => groupLabel(session.groups.find((g) => g.memberIds.includes(id))?.name ?? '', t);
  return (
    <main className="screen">
      <div className="shade full" style={{ position: 'fixed' }} />
      <div className="results" style={{ position: 'relative' }}>
        <div className="screen-head wrap"><h2>{t.results.final}</h2><span className="soft">{groups ? t.results.summary(session.people.length, session.groups.length) : t.results.catches(session.picks.length, CATS[cat].name, session.misses)}</span></div>
        <div className="toolbar"><Leave /><Share session={session} say={say} />{groups && <button className="btn push" onClick={() => go('groups')}>{t.results.backGroups}</button>}</div>
        <section className="panel">
          <h3 style={{ marginBottom: 12 }}>{groups ? t.results.everyone : t.results.order}</h3>
          {session.picks.length ? <ol className="record" data-testid="record">{session.picks.map((p) => <li key={p.order} data-id={p.participantId}><span className="num">{p.order}</span><span>{names.get(p.participantId)}</span>{groups && <span className="soft small">{group(p.participantId)}</span>}</li>)}</ol> : <p className="soft">{t.results.nobody}</p>}
          {!groups && session.noRepeat && left.length > 0 && <p className="soft small" style={{ marginTop: 20 }}>{t.results.notPicked} {left.map((p) => names.get(p.id)).join(', ')}</p>}
        </section>
      </div>
      {toast && <p className="toast" role="status">{toast}</p>}
    </main>
  );
}
