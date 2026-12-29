import { useGame } from '../../../store/game';
import { asset } from '../../../utils/assets';
import { CAT_IDS, CATS } from '../../characters/catalog';
import { useT } from '../../../i18n';
import { MuteButton, SettingsButton } from '../controls';
import { Icon } from '../Icon';

export function CatSelection({ loading }: { loading: boolean }) {
  const t = useT(), { cat, setCat, go, start } = useGame();
  return (
    <main className="screen cats">
      <div className="corner left"><MuteButton /><SettingsButton /></div>
      <section className="panel cats-panel">
        <div className="row" style={{ gap: 12 }}><button className="btn icon compact" onClick={() => go('setup')} aria-label={t.cats.back} title={t.cats.back}><Icon name="back" /></button><h2>{t.cats.title}</h2></div>
        <div className="cat-cards" role="radiogroup" aria-label={t.cats.choose}>
          {CAT_IDS.map((id) => {
            const c = t.cats[id];
            return (
              <label className="cat-card" key={id}>
                <input type="radio" name="cat" value={id} checked={cat === id} onChange={() => setCat(id)} />
                <img src={asset(`characters/${id}/portrait.webp`)} alt="" width={128} height={132} />
                <div className="info"><h3>{CATS[id].name}</h3><div className="title">{c.title}</div><p>{c.text}</p><div className="traits">{c.traits.join(' · ')}</div></div>
                <span className="tick"><Icon name="check" /></span>
              </label>
            );
          })}
        </div>
        <button className="btn primary big" style={{ width: '100%' }} onClick={start} disabled={loading}>{loading ? t.cats.wait(CATS[cat].name) : t.cats.go(CATS[cat].name)}</button>
      </section>
    </main>
  );
}
