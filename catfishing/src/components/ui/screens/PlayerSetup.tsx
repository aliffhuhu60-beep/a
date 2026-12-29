import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { canStart, useGame } from '../../../store/game';
import { useT } from '../../../i18n';
import { groupCount, groupSizes } from '../../../systems/groups/groups';
import type { Gender, Participant } from '../../../types';
import { displayNames, MAX_NAME, MAX_PEOPLE, parseNames } from '../../../utils/names';
import { Segmented, Switch } from '../controls';
import { Confirm } from '../Dialog';
import { Icon } from '../Icon';

const GENDERS: readonly Gender[] = ['unspecified', 'female', 'male'];
function GenderSelect({ value, onChange, label }: { value: Gender; onChange: (g: Gender) => void; label: string }) {
  const t = useT();
  return <select className="field compact" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Gender)}>{GENDERS.map((v) => <option key={v} value={v}>{t.gender[v]}</option>)}</select>;
}

function Row({ p, i }: { p: Participant; i: number }) {
  const t = useT(), { editPerson, removePerson } = useGame(), [name, setName] = useState(p.name);
  useEffect(() => setName(p.name), [p.name]);
  const commit = () => { editPerson(p.id, { name }); setName(useGame.getState().people.find((x) => x.id === p.id)?.name ?? name); };
  return (
    <li>
      <span className="soft small num">{i + 1}</span>
      <input className="field compact" aria-label={t.setup.nameOf(i + 1)} value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setName(p.name); }} />
      <GenderSelect value={p.gender} onChange={(gender) => editPerson(p.id, { gender })} label={t.setup.genderOf(p.name)} />
      <button className="btn icon compact quiet" onClick={() => removePerson(p.id)} aria-label={t.setup.remove(p.name)} title={t.setup.remove(p.name)}><Icon name="trash" /></button>
    </li>
  );
}

function People() {
  const t = useT(), { people, addPerson, addMany, clearPeople } = useGame();
  const [tab, setTab] = useState<'one' | 'many'>('one'), [name, setName] = useState(''), [gender, setGender] = useState<Gender>('unspecified'), [text, setText] = useState(''), [note, setNote] = useState(''), [clearing, setClearing] = useState(false);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null), full = people.length >= MAX_PEOPLE, found = parseNames(text).length;
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (addPerson(name, gender)) { setName(''); setNote(''); requestAnimationFrame(() => list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })); } else setNote(full ? t.setup.full(MAX_PEOPLE) : t.setup.typeFirst);
    input.current?.focus();
  };
  const paste = () => {
    const r = addMany(text);
    setNote(r.added ? `${t.setup.added(r.added)}${r.skipped ? ` ${t.setup.skipped(r.skipped, MAX_PEOPLE)}` : ''}` : r.skipped ? t.setup.full(MAX_PEOPLE) : t.setup.noneFound);
    if (r.added) { setText(''); setTab('one'); }
  };
  const same = [...displayNames(people).values()].some((n, i) => n !== people[i].name);
  return (
    <section className="panel people" aria-labelledby="people-h">
      <div className="row"><h3 id="people-h">{t.setup.people}</h3><span className="push soft small num" data-testid="count">{t.people(people.length)}</span></div>
      <Segmented label={t.setup.how} value={tab} onChange={(v) => { setTab(v); setNote(''); }} options={[['one', t.setup.one], ['many', t.setup.many]]} />
      {tab === 'one' ? (
        <form className="add" onSubmit={add}>
          <input ref={input} className="field" placeholder={t.setup.name} aria-label={t.setup.name} value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} autoComplete="off" enterKeyHint="done" />
          <GenderSelect value={gender} onChange={setGender} label={t.setup.genderOptional} />
          <button className="btn" type="submit" disabled={full}>{t.setup.add}</button>
        </form>
      ) : (
        <div className="stack">
          <textarea className="field" aria-label={t.setup.pasteLabel} placeholder={t.setup.pasteExample} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="soft small">{t.setup.pasteHint}</p>
          <button className="btn" onClick={paste} disabled={!found}>{t.setup.addN(found)}</button>
        </div>
      )}
      <p role="status" className="small soft" hidden={!note}>{note}</p>
      {people.length ? (
        <>
          <ul className="people-list" ref={list} aria-label={t.setup.list}>{people.map((p, i) => <Row key={p.id} p={p} i={i} />)}</ul>
          <div className="row wrap">
            <span className="soft small grow">{same ? t.setup.same : t.setup.genderNote}</span>
            <button className="link" onClick={() => setClearing(true)}>{t.setup.clear}</button>
          </div>
        </>
      ) : <p className="empty">{t.setup.empty}</p>}
      {clearing && <Confirm title={t.setup.clearTitle} text={t.setup.clearText(people.length)} action={t.setup.clear} onNo={() => setClearing(false)} onYes={() => { clearPeople(); setClearing(false); }} />}
    </section>
  );
}

function Stepper({ value, max, label, onChange }: { value: number; max: number; label: string; onChange: (n: number) => void }) {
  const t = useT(), [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const set = (n: number) => onChange(Math.min(max, Math.max(1, n)));
  return (
    <div className="stepper">
      <button className="btn icon" onClick={() => set(value - 1)} disabled={value <= 1} aria-label={t.setup.fewer(label)}><Icon name="minus" /></button>
      <input className="field" inputMode="numeric" aria-label={label} value={text} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 3); setText(v); if (Number(v) >= 1) set(Number(v)); }} onBlur={() => setText(String(value))} />
      <button className="btn icon" onClick={() => set(value + 1)} disabled={value >= max} aria-label={t.setup.more(label)}><Icon name="plus" /></button>
    </div>
  );
}

function Rules() {
  const t = useT(), { mode, setMode, noRepeat, setNoRepeat, groupSettings: g, setGroupSettings, people, history } = useGame(), id = useId();
  const n = people.length, genders = people.some((p) => p.gender !== 'unspecified'), sizes = groupSizes(n, groupCount(n, g.rule));
  return (
    <section className="panel stack" aria-labelledby={id}>
      <h3 id={id}>{t.setup.game}</h3>
      <Segmented label={t.setup.mode} value={mode} onChange={setMode} options={[['individual', t.setup.individual], ['groups', t.setup.groups]]} />
      {mode === 'individual' ? (
        <>
          <p className="soft small">{t.setup.individualText}</p>
          <Switch title={t.setup.noRepeat} checked={noRepeat} onChange={setNoRepeat}>{noRepeat ? t.setup.noRepeatOn : t.setup.noRepeatOff}</Switch>
        </>
      ) : (
        <>
          <p className="soft small">{t.setup.groupsText}</p>
          <Segmented label={t.setup.groupBy} value={g.rule.by} onChange={(by) => setGroupSettings({ rule: { by, value: by === 'size' ? Math.max(2, Math.round(n / Math.max(1, groupCount(n, g.rule))) || 4) : Math.max(1, groupCount(n, g.rule) || 2) } })} options={[['count', t.setup.byCount], ['size', t.setup.bySize]]} />
          <Stepper value={g.rule.value} max={Math.max(2, n || 100)} label={g.rule.by === 'count' ? t.setup.byCount : t.setup.bySize} onChange={(value) => setGroupSettings({ rule: { ...g.rule, value } })} />
          <p className="hint" role="status" data-testid="sizes">{t.setup.sizes(n, sizes.length, [...new Set(sizes)])}</p>
          <div>
            <Switch title={t.setup.balance} checked={g.balance} onChange={(balance) => setGroupSettings({ balance })}>{g.balance && !genders ? t.setup.balanceNone : t.setup.balanceOn}</Switch>
            <Switch title={t.setup.fresh} checked={g.freshTeams} onChange={(freshTeams) => setGroupSettings({ freshTeams })}>{history.length ? t.setup.freshSome(history.length) : t.setup.freshNone}</Switch>
          </div>
        </>
      )}
    </section>
  );
}

export function PlayerSetup() {
  const t = useT(), s = useGame(), ok = canStart(s), need = s.mode === 'groups' ? 2 : 1;
  return (
    <main className="screen">
      <div className="shade full" style={{ position: 'fixed' }} />
      <div className="setup" style={{ position: 'relative' }}>
        <div className="screen-head"><button className="btn icon" onClick={() => s.go('menu')} aria-label={t.common.backMenu} title={t.common.backMenu}><Icon name="back" /></button><h2>{t.setup.title}</h2></div>
        <div className="setup-grid">
          <People />
          <div className="stack">
            <Rules />
            <button className="btn primary big" disabled={!ok} onClick={() => s.go('cats')}>{t.setup.next}</button>
            {!ok && <p className="soft small" style={{ textAlign: 'center' }}>{t.setup.need(need)}</p>}
          </div>
        </div>
      </div>
    </main>
  );
}
