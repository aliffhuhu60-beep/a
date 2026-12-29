import type { ReactNode } from 'react';
import { useGame } from '../../store/game';
import { useSettings } from '../../store/settings';
import { Icon } from './Icon';

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => <label key={v}><input type="radio" name={label} value={v} checked={v === value} onChange={() => onChange(v)} />{text}</label>)}
    </div>
  );
}
export function Switch({ checked, onChange, title, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: string; children?: ReactNode; disabled?: boolean }) {
  return (
    <label className="switch"><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span><b>{title}</b>{children && <span className="soft small">{children}</span>}</span></label>
  );
}
export function MuteButton() {
  const muted = useSettings((s) => s.muted), set = useSettings((s) => s.set);
  return <button className="btn icon" onClick={() => set({ muted: !muted })} aria-pressed={muted} aria-label={muted ? 'Turn sound on' : 'Mute all sound'} title={muted ? 'Turn sound on' : 'Mute all sound'}><Icon name={muted ? 'mute' : 'sound'} /></button>;
}
export function SettingsButton() {
  const open = useGame((s) => s.open);
  return <button className="btn icon" onClick={() => open('settings')} aria-label="Settings" title="Settings"><Icon name="sliders" /></button>;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
