import { useGame } from '../../../store/game';
import { asset } from '../../../utils/assets';
import { CAT_IDS, CATS } from '../../characters/catalog';
import { MuteButton, SettingsButton } from '../controls';
import { Icon } from '../Icon';

export function CatSelection({ loading }: { loading: boolean }) {
  const { cat, setCat, go, start } = useGame();
  return (
    <main className="screen cats">
      <div className="corner"><MuteButton /><SettingsButton /></div>
      <section className="panel cats-panel">
        <div className="row" style={{ gap: 12 }}><button className="btn icon compact" onClick={() => go('setup')} aria-label="Back to people" title="Back to people"><Icon name="back" /></button><h2>Who goes fishing?</h2></div>
        <div className="cat-cards" role="radiogroup" aria-label="Choose a cat">
          {CAT_IDS.map((id) => {
            const c = CATS[id];
            return (
              <label className="cat-card" key={id}>
                <input type="radio" name="cat" value={id} checked={cat === id} onChange={() => setCat(id)} />
                <img src={asset(`characters/${id}/portrait.webp`)} alt="" width={128} height={132} />
                <div className="info"><h3>{c.name}</h3><div className="title">{c.title}</div><p>{c.personality}</p><div className="traits">{c.traits.join(' · ')}</div></div>
                <span className="tick"><Icon name="check" /></span>
              </label>
            );
          })}
        </div>
        <button className="btn primary big" style={{ width: '100%' }} onClick={start} disabled={loading}>{loading ? `${CATS[cat].name} is on the way` : `Go fishing with ${CATS[cat].name}`}</button>
      </section>
    </main>
  );
}
