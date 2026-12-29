import { useEffect, useMemo, useState } from 'react';
import { useGame, type Session } from '../../../store/game';
import { genderCounts, type Group } from '../../../systems/groups/groups';
import { copyText, download, groupsCsv, groupsText, picksCsv, picksText } from '../../../utils/export';
import { displayNames } from '../../../utils/names';
import { CATS } from '../../characters/catalog';
import { plural } from '../controls';
import { Confirm } from '../Dialog';
import { Icon } from '../Icon';

const LABEL = { male: 'Male', female: 'Female', unspecified: 'Unspecified' } as const, COLOUR = { male: 'var(--teal)', female: 'var(--amber)', unspecified: 'var(--moss)' } as const;
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

function useToast(): [string, (m: string) => void] {
  const [m, set] = useState('');
  useEffect(() => { if (!m) return; const t = setTimeout(() => set(''), 2600); return () => clearTimeout(t); }, [m]);
  return [m, set];
}
function Share({ session, say }: { session: Session; say: (m: string) => void }) {
  const groups = session.mode === 'groups';
  return (
    <>
      <button className="btn" onClick={async () => say((await copyText(groups ? groupsText(session.groups, session.people) : picksText(session.picks, session.people))) ? 'Copied to the clipboard' : 'Copying was blocked by the browser. Use Export instead.')}><Icon name="copy" />Copy</button>
      <button className="btn" onClick={() => { download(`catfishing-${groups ? 'groups' : 'picks'}-${stamp()}.csv`, groups ? groupsCsv(session.groups, session.people) : picksCsv(session.picks, session.people)); say('Saved as a CSV file'); }}><Icon name="download" />Export</button>
    </>
  );
}
function Leave() {
  const { go, start, quit } = useGame(), [again, setAgain] = useState(false);
  return (
    <>
      <button className="btn primary" onClick={() => setAgain(true)}><Icon name="again" />Play again</button>
      <button className="btn" onClick={() => { quit(); go('menu'); }}><Icon name="home" />Menu</button>
      {again && <Confirm title="Play again?" text="A new game starts with the same people and settings. These results will be replaced, so copy or export them first if you need them." action="Play again" onNo={() => setAgain(false)} onYes={() => { setAgain(false); if (!start()) go('setup'); }} />}
    </>
  );
}
const None = () => { const go = useGame((s) => s.go); return <main className="screen"><div className="shade full" /><div className="results panel stack" style={{ position: 'relative' }}><h2>No results yet</h2><p className="soft">Play a game and the record will appear here.</p><button className="btn primary" onClick={() => go('menu')}>Back to menu</button></div></main>; };

function GroupCard({ g, session, editing }: { g: Group; session: Session; editing: boolean }) {
  const { move, renameGroup } = useGame(), names = displayNames(session.people), c = genderCounts(g, session.people), by = new Map(session.people.map((p) => [p.id, p.gender])), gendered = session.people.some((p) => p.gender !== 'unspecified');
  const [name, setName] = useState(g.name);
  useEffect(() => setName(g.name), [g.name]);
  return (
    <section className="panel group" aria-label={g.name}>
      <div className="panel-head">
        {editing ? <input className="field compact name-field" value={name} maxLength={40} aria-label={`Name of ${g.name}`} onChange={(e) => setName(e.target.value)} onBlur={() => { renameGroup(g.id, name); if (!name.trim()) setName(g.name); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> : <h3 className="grow">{g.name}</h3>}
        <span className="count num">{plural(g.memberIds.length, 'person', 'people')}</span>
      </div>
      {gendered && g.memberIds.length > 0 && (
        <>
          <div className="split" aria-hidden>{(['female', 'male', 'unspecified'] as const).map((k) => c[k] > 0 && <i key={k} style={{ flex: c[k], background: COLOUR[k] }} />)}</div>
          <div className="key">{(['female', 'male', 'unspecified'] as const).map((k) => c[k] > 0 && <span key={k} style={{ '--c': COLOUR[k] } as React.CSSProperties}>{c[k]} {LABEL[k].toLowerCase()}</span>)}</div>
        </>
      )}
      {g.memberIds.length ? (
        <ul className="members">{g.memberIds.map((id) => (
          <li key={id} data-id={id}><span className="grow">{names.get(id)}</span>
            {editing ? <select className="field compact" aria-label={`Move ${names.get(id)} to another group`} value={g.id} onChange={(e) => move(id, e.target.value)}>{session.groups.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select> : gendered && <span className="g">{LABEL[by.get(id) ?? 'unspecified']}</span>}
          </li>))}
        </ul>
      ) : <p className="soft small">Empty. Move someone here, or shuffle again.</p>}
    </section>
  );
}

export function GroupResults() {
  const { session, regroup, go, groupSettings } = useGame(), [editing, setEditing] = useState(false), [ask, setAsk] = useState(false), [toast, say] = useToast();
  if (!session?.done || session.mode !== 'groups') return <None />;
  return (
    <main className="screen">
      <div className="shade full" style={{ position: 'fixed' }} />
      <div className="results" style={{ position: 'relative' }}>
        <div className="screen-head wrap"><h2>The groups</h2><span className="soft">{plural(session.people.length, 'person', 'people')} in {plural(session.groups.length, 'group')}</span></div>
        <div className="toolbar">
          <button className={editing ? 'btn primary' : 'btn'} aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done editing' : 'Edit groups'}</button>
          <button className="btn" onClick={() => setAsk(true)}><Icon name="shuffle" />Shuffle again</button>
          <Share session={session} say={say} />
          <button className="btn push" onClick={() => go('results')}>Final results</button>
        </div>
        <div className="group-grid">{session.groups.map((g) => <GroupCard key={g.id} g={g} session={session} editing={editing} />)}</div>
      </div>
      {ask && <Confirm title="Shuffle again?" text={`Everyone is dealt into ${plural(session.groups.length, 'new group')}, and any changes you made by hand are replaced.${groupSettings.freshTeams ? ' Earlier team-mates are kept apart where possible.' : ''}`} action="Shuffle" onNo={() => setAsk(false)} onYes={() => { regroup(); setAsk(false); say('New groups drawn'); }} />}
      {toast && <p className="toast" role="status">{toast}</p>}
    </main>
  );
}

export function FinalResults() {
  const { session, cat, go } = useGame(), [toast, say] = useToast(), names = useMemo(() => displayNames(session?.people ?? []), [session?.people]);
  if (!session || (!session.done && !session.picks.length)) return <None />;
  const groups = session.mode === 'groups', left = session.people.filter((p) => !session.picks.some((k) => k.participantId === p.id));
  const group = (id: string) => session.groups.find((g) => g.memberIds.includes(id))?.name;
  return (
    <main className="screen">
      <div className="shade full" style={{ position: 'fixed' }} />
      <div className="results" style={{ position: 'relative' }}>
        <div className="screen-head wrap"><h2>Final results</h2><span className="soft">{groups ? `${plural(session.people.length, 'person', 'people')} in ${plural(session.groups.length, 'group')}` : `${plural(session.picks.length, 'catch', 'catches')} with ${CATS[cat].name}, ${plural(session.misses, 'fish', 'fish')} got away`}</span></div>
        <div className="toolbar"><Leave /><Share session={session} say={say} />{groups && <button className="btn push" onClick={() => go('groups')}>Back to groups</button>}</div>
        <section className="panel">
          <h3 style={{ marginBottom: 12 }}>{groups ? 'Everyone and their group' : 'In the order they were caught'}</h3>
          {session.picks.length ? <ol className="record" data-testid="record">{session.picks.map((p) => <li key={p.order} data-id={p.participantId}><span className="num">{p.order}</span><span>{names.get(p.participantId)}</span>{groups && <span className="soft small">{group(p.participantId)}</span>}</li>)}</ol> : <p className="soft">Nobody was picked in this game.</p>}
          {!groups && session.noRepeat && left.length > 0 && <p className="soft small" style={{ marginTop: 20 }}>Not picked: {left.map((p) => names.get(p.id)).join(', ')}</p>}
        </section>
      </div>
      {toast && <p className="toast" role="status">{toast}</p>}
    </main>
  );
}
