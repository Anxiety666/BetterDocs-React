'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

type ToastKind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}
export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Action destructrice ou irréversible : bouton d'avertissement. */
  danger?: boolean;
}

interface Feedback {
  success(text: string): void;
  error(text: string): void;
  info(text: string): void;
  confirm(opts: ConfirmOptions): Promise<boolean>;
}
const Ctx = createContext<Feedback | null>(null);

export function useFeedback(): Feedback {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFeedback doit être utilisé sous <FeedbackProvider>');
  return v;
}

const STYLE: Record<ToastKind, string> = {
  success: 'border-ok/50 text-ok',
  error: 'border-crimson/60 text-crimson',
  info: 'border-gold/50 text-gold',
};
const ICON: Record<ToastKind, 'check' | 'alert' | 'info'> = { success: 'check', error: 'alert', info: 'info' };

/** Notifications visuelles (annoncées aux lecteurs d'écran) et boîtes de confirmation (élément <dialog> natif : focus piégé, Échap). */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const [pending, setPending] = useState<{ opts: ConfirmOptions; resolve: (v: boolean) => void } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const push = useCallback((kind: ToastKind, text: string) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    // Les erreurs restent plus longtemps : elles demandent une lecture attentive.
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 9000 : 5000);
  }, []);

  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({ opts, resolve });
      }),
    [],
  );

  useEffect(() => {
    const el = dialog.current;
    if (pending && el && !el.open) el.showModal();
  }, [pending]);

  const settle = (value: boolean) => {
    pending?.resolve(value);
    dialog.current?.close();
    setPending(null);
  };

  const api = useMemo<Feedback>(
    () => ({ success: (t) => push('success', t), error: (t) => push('error', t), info: (t) => push('info', t), confirm }),
    [push, confirm],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`card pointer-events-auto flex w-full max-w-sm items-start gap-3 !bg-panel p-3 text-sm shadow-xl ${STYLE[t.kind]}`}
          >
            <Icon name={ICON[t.kind]} className="mt-0.5 size-4 shrink-0" />
            <p className="flex-1 text-fg">{t.text}</p>
            <button
              type="button"
              className="text-dim hover:text-fg"
              aria-label="Fermer la notification"
              onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}
            >
              <Icon name="close" className="size-4" />
            </button>
          </div>
        ))}
      </div>
      {pending && (
        <dialog
          ref={dialog}
          aria-labelledby="confirm-title"
          onCancel={(e) => {
            e.preventDefault();
            settle(false);
          }}
          className="card m-auto w-[min(28rem,calc(100vw-2rem))] !bg-panel p-0 text-fg backdrop:bg-black/70"
        >
          <div className="p-6">
            <h2 id="confirm-title" className="text-lg font-black uppercase tracking-wide">
              {pending.opts.title}
            </h2>
            <div className="mt-3 text-sm text-dim">{pending.opts.message}</div>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" className="btn" onClick={() => settle(false)} autoFocus>
                {pending.opts.cancelLabel ?? 'Annuler'}
              </button>
              <button type="button" className={`btn ${pending.opts.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => settle(true)}>
                {pending.opts.confirmLabel ?? 'Confirmer'}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </Ctx.Provider>
  );
}
