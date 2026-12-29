import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { canStart, useGame } from '../../../store/game';
import { describeSizes, groupCount } from '../../../systems/groups/groups';
import type { Gender, Participant } from '../../../types';
import { displayNames, MAX_NAME, MAX_PEOPLE, parseNames } from '../../../utils/names';
import { plural, Segmented, Switch } from '../controls';
import { Confirm } from '../Dialog';
import { Icon } from '../Icon';

export const GENDERS: readonly (readonly [Gender, string])[] = [['unspecified', 'Unspecified'], ['female', 'Female'], ['male', 'Male']];
function GenderSelect({ value, onChange, label }: { value: Gender; onChange: (g: Gender) => void; label: string }) {
  return <select className="field compact" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Gender)}>{GENDERS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>;
}

function Row({ p, i }: { p: Participant; i: number }) {
  const { editPerson, removePerson } = useGame(), [name, setName] = useState(p.name);
  useEffect(() => setName(p.name), [p.name]);
  const commit = () => { editPerson(p.id, { name }); setName(useGame.getState().people.find((x) => x.id === p.id)?.name ?? name); };
  return (
    <li>
      <span className="soft small num">{i + 1}</span>
      <input className="field compact" aria-label={`Name of person ${i + 1}`} value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setName(p.name); }} />
      <GenderSelect value={p.gender} onChange={(gender) => editPerson(p.id, { gender })} label={`Gender of ${p.name}, optional`} />
      <button className="btn icon compact quiet" onClick={() => removePerson(p.id)} aria-label={`Remove ${p.name}`} title={`Remove ${p.name}`}><Icon name="trash" /></button>
    </li>
  );
}

function People() {
  const { people, addPerson, addMany, clearPeople } = useGame();
  const [tab, setTab] = useState<'one' | 'many'>('one'), [name, setName] = useState(''), [gender, setGender] = useState<Gender>('unspecified'), [text, setText] = useState(''), [note, setNote] = useState(''), [clearing, setClearing] = useState(false);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null), full = people.length >= MAX_PEOPLE, found = parseNames(text).length;
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (addPerson(name, gender)) { setName(''); setNote(''); requestAnimationFrame(() => list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })); } else setNote(full ? `The creek holds up to ${MAX_PEOPLE} people.` : 'Type a name first.');
    input.current?.focus();
  };
  const paste = () => {
    const r = addMany(text);
    setNote(r.added ? `Added ${plural(r.added, 'person', 'people')}.${r.skipped ? ` ${r.skipped} did not fit: the limit is ${MAX_PEOPLE}.` : ''}` : r.skipped ? `The creek holds up to ${MAX_PEOPLE} people.` : 'No names found in that text.');
    if (r.added) { setText(''); setTab('one'); }
  };
  const same = [...displayNames(people).values()].some((n, i) => n !== people[i].name);
  return (
    <section className="panel people" aria-labelledby="people-h">
      <div className="row"><h3 id="people-h">People</h3><span className="push soft small num" data-testid="count">{plural(people.length, 'person', 'people')}</span></div>
      <Segmented label="How to add people" value={tab} onChange={(t) => { setTab(t); setNote(''); }} options={[['one', 'One at a time'], ['many', 'Paste a list']]} />
      {tab === 'one' ? (
        <form className="add" onSubmit={add}>
          <input ref={input} className="field" placeholder="Name" aria-label="Name" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} autoComplete="off" enterKeyHint="done" />
          <GenderSelect value={gender} onChange={setGender} label="Gender, optional" />
          <button className="btn" type="submit" disabled={full}>Add</button>
        </form>
      ) : (
        <div className="stack">
          <textarea className="field" aria-label="Paste names, one per line" placeholder={'Aina\nBen, M\nChong Wei'} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="soft small">One name per line, or separated by commas. You can add a gender after a comma: “Ben, M”.</p>
          <button className="btn" onClick={paste} disabled={!found}>{found ? `Add ${plural(found, 'person', 'people')}` : 'Add people'}</button>
        </div>
      )}
      <p role="status" className="small soft" hidden={!note}>{note}</p>
      {people.length ? (
        <>
          <ul className="people-list" ref={list} aria-label="People taking part">{people.map((p, i) => <Row key={p.id} p={p} i={i} />)}</ul>
          <div className="row wrap">
            <span className="soft small grow">{same ? 'People who share a name are numbered in the creek.' : 'Gender is optional and only used to balance groups.'}</span>
            <button className="link" onClick={() => setClearing(true)}>Remove everyone</button>
          </div>
        </>
      ) : <p className="empty">No one here yet. Each person you add becomes one fish.</p>}
      {clearing && <Confirm title="Remove everyone?" text={`This clears all ${people.length} names from the list.`} action="Remove everyone" onNo={() => setClearing(false)} onYes={() => { clearPeople(); setClearing(false); }} />}
    </section>
  );
}

function Stepper({ value, max, label, onChange }: { value: number; max: number; label: string; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const set = (n: number) => onChange(Math.min(max, Math.max(1, n)));
  return (
    <div className="stepper">
      <button className="btn icon" onClick={() => set(value - 1)} disabled={value <= 1} aria-label={`Fewer: ${label}`}><Icon name="minus" /></button>
      <input className="field" inputMode="numeric" aria-label={label} value={text} onChange={(e) => { const t = e.target.value.replace(/\D/g, '').slice(0, 3); setText(t); if (Number(t) >= 1) set(Number(t)); }} onBlur={() => setText(String(value))} />
      <button className="btn icon" onClick={() => set(value + 1)} disabled={value >= max} aria-label={`More: ${label}`}><Icon name="plus" /></button>
    </div>
  );
}

function Rules() {
  const { mode, setMode, noRepeat, setNoRepeat, groupSettings: g, setGroupSettings, people, history } = useGame(), id = useId();
  const n = people.length, genders = people.some((p) => p.gender !== 'unspecified');
  return (
    <section className="panel stack" aria-labelledby={id}>
      <h3 id={id}>Game</h3>
      <Segmented label="Game mode" value={mode} onChange={setMode} options={[['individual', 'Pick one by one'], ['groups', 'Make groups']]} />
      {mode === 'individual' ? (
        <>
          <p className="soft small">The cat catches one fish at a time. Each catch chooses exactly one person.</p>
          <Switch title="Nobody is picked twice" checked={noRepeat} onChange={setNoRepeat}>{noRepeat ? 'A person leaves the creek once picked.' : 'Everyone stays in the creek, so a name can come up again.'}</Switch>
        </>
      ) : (
        <>
          <p className="soft small">Each catch puts one person in a group. Everyone gets exactly one place.</p>
          <Segmented label="Group by" value={g.rule.by} onChange={(by) => setGroupSettings({ rule: { by, value: by === 'size' ? Math.max(2, Math.round(n / Math.max(1, groupCount(n, g.rule))) || 4) : Math.max(1, groupCount(n, g.rule) || 2) } })} options={[['count', 'Number of groups'], ['size', 'People per group']]} />
          <Stepper value={g.rule.value} max={Math.max(2, n || 100)} label={g.rule.by === 'count' ? 'Number of groups' : 'People per group'} onChange={(value) => setGroupSettings({ rule: { ...g.rule, value } })} />
          <p className="hint" role="status" data-testid="sizes">{describeSizes(n, g.rule)}</p>
          <div>
            <Switch title="Balance genders" checked={g.balance} onChange={(balance) => setGroupSettings({ balance })}>{g.balance && !genders ? 'No genders are set yet, so this has no effect. ' : 'Spreads each gender as evenly as the numbers allow. '}Unspecified people are always included.</Switch>
            <Switch title="Avoid earlier team-mates" checked={g.freshTeams} onChange={(freshTeams) => setGroupSettings({ freshTeams })}>{history.length ? `Keeps apart people who shared a group in your last ${plural(history.length, 'line-up')}, where possible.` : 'When you shuffle or play again, people who already shared a group are kept apart where possible.'}</Switch>
          </div>
        </>
      )}
    </section>
  );
}

export function PlayerSetup() {
  const s = useGame(), ok = canStart(s), need = s.mode === 'groups' ? 2 : 1;
  return (
    <main className="screen">
      <div className="shade full" style={{ position: 'fixed' }} />
      <div className="setup" style={{ position: 'relative' }}>
        <div className="screen-head"><button className="btn icon" onClick={() => s.go('menu')} aria-label="Back to menu" title="Back to menu"><Icon name="back" /></button><h2>Who is in the creek?</h2></div>
        <div className="setup-grid">
          <People />
          <div className="stack">
            <Rules />
            <button className="btn primary big" disabled={!ok} onClick={() => s.go('cats')}>Choose a cat</button>
            {!ok && <p className="soft small" style={{ textAlign: 'center' }}>Add at least {need === 1 ? 'one person' : 'two people'} to continue.</p>}
          </div>
        </div>
      </div>
    </main>
  );
}
