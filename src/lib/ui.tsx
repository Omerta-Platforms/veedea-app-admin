import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface Ui {
  toast: (message: string, bad?: boolean) => void;
  confirm: (title: string, message: string, action?: string) => Promise<boolean>;
}
const UiContext = createContext<Ui>({ toast: () => {}, confirm: async () => false });
export const useUi = () => useContext(UiContext);

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; bad: boolean }[]>([]);
  const [ask, setAsk] = useState<{ title: string; message: string; action: string; resolve: (v: boolean) => void } | null>(null);
  const next = useRef(0);
  const toast = useCallback((message: string, bad = false) => {
    const id = ++next.current;
    setToasts((t) => [...t, { id, message, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 7000 : 3500);
  }, []);
  const confirm = useCallback((title: string, message: string, action = 'Confirm') =>
    new Promise<boolean>((resolve) => setAsk({ title, message, action, resolve })), []);
  const answer = (v: boolean) => { ask?.resolve(v); setAsk(null); };
  return (
    <UiContext.Provider value={{ toast, confirm }}>
      {children}
      {ask && (
        <Modal title={ask.title} narrow onClose={() => answer(false)}
          footer={<><button className="btn ghost" onClick={() => answer(false)}>Cancel</button><button className="btn primary" onClick={() => answer(true)}>{ask.action}</button></>}>
          <p>{ask.message}</p>
        </Modal>
      )}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}>{t.message}</div>)}
      </div>
    </UiContext.Provider>
  );
}

export function Modal({ title, children, footer, onClose, narrow }: { title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; narrow?: boolean }) {
  const close = useRef(onClose);
  close.current = onClose;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); previous?.focus?.(); };
  }, []);
  return (
    <div className="overlay">
      <div ref={box} tabIndex={-1} className={`modal ${narrow ? 'narrow' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="btn ghost small" aria-label="Close" onClick={onClose}><X size={16} /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function PageHead({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}

/** Loading, error and empty states in one place. */
export function State({ query, empty, children }: { query: { isLoading: boolean; error: unknown; refetch: () => void }; empty?: string | false; children: ReactNode }) {
  if (query.isLoading) return <div aria-busy="true"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>;
  if (query.error) return <div className="notice error">{(query.error as Error).message} <button className="btn small" onClick={() => query.refetch()}>Try again</button></div>;
  if (empty) return <div className="card empty">{empty}</div>;
  return <>{children}</>;
}

export const Badge = ({ tone, children }: { tone?: 'good' | 'warn' | 'bad'; children: ReactNode }) => <span className={`badge ${tone ?? ''}`}>{children}</span>;
