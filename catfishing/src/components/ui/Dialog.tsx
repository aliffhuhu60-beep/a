import { useEffect, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { Icon } from './Icon';

/** Native modal dialog: focus stays inside, Escape closes it, and focus returns to where it was. */
export function Dialog({ title, onClose, children, narrow }: { title: string; onClose: () => void; children: ReactNode; narrow?: boolean }) {
  const t = useT(), ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!, before = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    return () => { d.close(); before?.isConnected && before.focus(); };
  }, []);
  return (
    <dialog ref={ref} className={narrow ? 'narrow' : undefined} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <header><h2>{title}</h2><button className="btn icon compact quiet" onClick={onClose} aria-label={t.common.close}><Icon name="close" /></button></header>
      <div className="body">{children}</div>
    </dialog>
  );
}
export function Confirm({ title, text, action, onYes, onNo }: { title: string; text: string; action: string; onYes: () => void; onNo: () => void }) {
  const t = useT();
  return (
    <Dialog title={title} onClose={onNo} narrow>
      <p className="soft">{text}</p>
      <div className="row wrap"><button className="btn primary grow" onClick={onYes}>{action}</button><button className="btn grow" onClick={onNo}>{t.common.cancel}</button></div>
    </Dialog>
  );
}
