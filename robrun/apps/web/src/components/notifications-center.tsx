'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { GameIcon } from './ui/game-icon';
import { NOTIFICATION_CATEGORY_ICON } from '@/lib/premium-art';
import { Empty } from './ui/states';

type Category = 'SYSTEM' | 'EVENTS' | 'PROGRESSION' | 'REMINDERS' | 'AUTOMATION' | 'ANNOUNCEMENTS';
interface Item {
  id: string;
  category: Category;
  categoryLabel: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  title: string;
  body: string;
  href: string | null;
  count: number;
  read: boolean;
  updatedAt: string;
}
interface List {
  items: Item[];
  unread: number;
  byCategory: Record<Category, number>;
  nextCursor: string | null;
}
interface Prefs {
  mutedCategories: Category[];
  quietStart: string | null;
  quietEnd: string | null;
}

const LABELS: Record<Category, string> = {
  SYSTEM: 'Système',
  EVENTS: 'Opérations',
  PROGRESSION: 'Progression',
  REMINDERS: 'Rappels',
  AUTOMATION: 'Automatisations',
  ANNOUNCEMENTS: 'Annonces',
};
const CATS = Object.keys(LABELS) as Category[];

const when = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });

/** Événement du navigateur : la pastille de la navigation se met à jour sans attendre son prochain relevé. */
export const NOTIF_CHANGED = 'robrun:notifications-changed';

export function NotificationsCenter({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [cat, setCat] = useState<Category | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [list, setList] = useState<List | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);

  const load = useCallback(
    async (more?: string) => {
      const qs = new URLSearchParams();
      if (cat) qs.set('categorie', cat);
      if (unreadOnly) qs.set('nonlues', '1');
      if (more) qs.set('curseur', more);
      const r = await api<List>(`/api/notifications?${qs}`, csrfToken);
      if (!r.ok) return fb.error(r.message);
      setList((old) => (more && old ? { ...r.data, items: [...old.items, ...r.data.items] } : r.data));
      window.dispatchEvent(new Event(NOTIF_CHANGED));
    },
    [cat, unreadOnly, csrfToken, fb],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    void api<Prefs>('/api/notifications/prefs', csrfToken).then((r) => r.ok && setPrefs(r.data));
  }, [csrfToken]);

  async function act(url: string, json: unknown, okText?: string) {
    setBusy(true);
    const r = await api(url, csrfToken, { method: 'POST', json });
    setBusy(false);
    if (!r.ok) return fb.error(r.message);
    if (okText) fb.success(okText);
    await load();
  }
  async function savePrefs(next: Prefs) {
    setBusy(true);
    const r = await api<Prefs>('/api/notifications/prefs', csrfToken, { method: 'PUT', json: next });
    setBusy(false);
    if (!r.ok) return fb.error(r.message);
    setPrefs(r.data);
    fb.success('Préférences enregistrées.');
  }

  const act1 = 'btn-quiet inline-flex items-center gap-1.5 whitespace-nowrap text-sm';
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Filtres">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Catégories">
          <button
            type="button"
            className={cat === null ? 'btn btn-primary !py-1' : 'btn !py-1'}
            aria-pressed={cat === null}
            onClick={() => setCat(null)}
          >
            Toutes{list ? ` (${list.unread})` : ''}
          </button>
          {CATS.map((c) => (
            <button
              key={c}
              type="button"
              className={cat === c ? 'btn btn-primary !py-1' : 'btn !py-1'}
              aria-pressed={cat === c}
              onClick={() => setCat(c)}
            >
              {LABELS[c]}
              {list && list.byCategory[c] > 0 ? ` (${list.byCategory[c]})` : ''}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm text-dim">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} /> Non lues seulement
        </label>
        <button
          type="button"
          className={act1}
          disabled={busy || !list || list.unread === 0}
          onClick={() => void act('/api/notifications/read', cat ? { all: true, category: cat } : { all: true })}
        >
          <Icon name="check" className="size-4" /> Tout marquer comme lu
        </button>
        <button type="button" className={act1} aria-expanded={showPrefs} onClick={() => setShowPrefs((v) => !v)}>
          <Icon name="cog" className="size-4" /> Préférences
        </button>
      </div>

      {showPrefs && prefs && <PrefsPanel prefs={prefs} busy={busy} onSave={(p) => void savePrefs(p)} />}

      {!list ? (
        <p className="text-sm text-dim" role="status">
          Chargement…
        </p>
      ) : list.items.length === 0 ? (
        <Empty>
          {unreadOnly || cat
            ? 'Aucune notification ne correspond à ce filtre.'
            : 'Aucune notification pour le moment. Elles apparaîtront ici.'}
        </Empty>
      ) : (
        <ul className="space-y-2" aria-label="Notifications">
          {list.items.map((n) => (
            <li key={n.id} className={`tile flex flex-wrap items-start gap-3 ${n.read ? 'opacity-70' : ''}`} data-unread={!n.read}>
              <GameIcon id={NOTIFICATION_CATEGORY_ICON[n.category]} size={32} className="shrink-0" />
              <span
                className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? 'bg-line-strong' : n.priority === 'HIGH' ? 'bg-signal' : 'bg-gold'}`}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {n.href ? (
                    <Link
                      className="underline-offset-2 hover:underline"
                      href={n.href}
                      onClick={() => !n.read && void api('/api/notifications/read', csrfToken, { method: 'POST', json: { id: n.id } })}
                    >
                      {n.title}
                    </Link>
                  ) : (
                    n.title
                  )}
                  {n.count > 1 && <span className="ml-2 text-sm font-normal text-dim">× {n.count}</span>}
                </p>
                {n.body && <p className="text-sm text-dim">{n.body}</p>}
                <p className="mt-1 text-xs text-dim">
                  {n.categoryLabel} · {when(n.updatedAt)}
                  {n.priority === 'HIGH' ? ' · importante' : ''}
                  {n.read ? '' : ' · non lue'}
                </p>
              </div>
              <div className="flex gap-1">
                {!n.read && (
                  <button type="button" className={act1} disabled={busy} onClick={() => void act('/api/notifications/read', { id: n.id })}>
                    Marquer comme lue
                  </button>
                )}
                <button
                  type="button"
                  className={act1}
                  disabled={busy}
                  aria-label={`Supprimer la notification « ${n.title} »`}
                  onClick={() => void act('/api/notifications/delete', { id: n.id }, 'Notification supprimée.')}
                >
                  Supprimer
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list?.nextCursor && (
        <button type="button" className="btn" disabled={busy} onClick={() => void load(list.nextCursor!)}>
          Afficher plus
        </button>
      )}
    </div>
  );
}

function PrefsPanel({ prefs, busy, onSave }: { prefs: Prefs; busy: boolean; onSave: (p: Prefs) => void }) {
  const [muted, setMuted] = useState<Category[]>(prefs.mutedCategories);
  const [qs, setQs] = useState(prefs.quietStart ?? '');
  const [qe, setQe] = useState(prefs.quietEnd ?? '');
  return (
    <section className="tile space-y-3" aria-label="Préférences de notification">
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Catégories reçues</legend>
        <p className="text-sm text-dim">Décochez une catégorie pour ne plus recevoir ses notifications sur le site.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {CATS.map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!muted.includes(c)}
                onChange={(e) => setMuted((m) => (e.target.checked ? m.filter((x) => x !== c) : [...m, c]))}
              />
              {LABELS[c]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Horaires silencieux (heure du clan)</legend>
        <p className="text-sm text-dim">
          Pendant cette plage, aucun canal externe (Discord, téléphone) ne vous dérangera, sauf les notifications importantes. Ces canaux
          sont pour l’instant désactivés : le réglage est déjà pris en compte.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label>
            De <input className="input w-28" type="time" value={qs} onChange={(e) => setQs(e.target.value)} />
          </label>
          <label>
            à <input className="input w-28" type="time" value={qe} onChange={(e) => setQe(e.target.value)} />
          </label>
          <button type="button" className="btn-quiet" onClick={() => (setQs(''), setQe(''))}>
            Aucun horaire
          </button>
        </div>
      </fieldset>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || (qs === '') !== (qe === '')}
        onClick={() => onSave({ mutedCategories: muted, quietStart: qs || null, quietEnd: qe || null })}
      >
        Enregistrer les préférences
      </button>
    </section>
  );
}
