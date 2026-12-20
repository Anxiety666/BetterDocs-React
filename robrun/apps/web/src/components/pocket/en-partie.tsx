'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { InstallApp } from '../pwa-register';
import { QuickNavButton } from '@/components/quick-nav';
import { GameIcon } from '../ui/game-icon';
import { POCKET_ICON } from '@/lib/premium-art';

export interface PocketLink {
  href: string;
  label: string;
}
export interface PocketEvent {
  id: string;
  title: string;
  startsAt: string;
  objective: string;
  myResponse: string | null;
}

const RESPONSE_FR: Record<string, string> = { PRESENT: 'Présent', MAYBE: 'Incertain', ABSENT: 'Absent' };
const PRESETS = [5, 10, 15, 30] as const;
const MAX_NOTES = 12;
const key = (userId: string, name: string) => `robrun.enpartie.${userId}.${name}`;

const LOCAL_EVENT = 'robrun:enpartie';
const noopSubscribe = () => () => undefined;
const subscribeLocal = (cb: () => void) => {
  window.addEventListener(LOCAL_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(LOCAL_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
};

/** Lecture/écriture tolérantes : un stockage indisponible ou altéré ne casse jamais l'écran (le contenu reste sur l'appareil). */
function useLocal<T>(storageKey: string, initial: T, valid: (v: unknown) => v is T): [T, (v: T) => void] {
  const raw = useSyncExternalStore(
    subscribeLocal,
    () => {
      try {
        return window.localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const [value, setValue] = useState<{ raw: string | null; v: T } | null>(null);
  let current = initial;
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (valid(parsed)) current = parsed;
    } catch {
      /* contenu altéré : ignoré */
    }
  }
  const shown = value?.raw === raw ? value.v : current;
  const set = useCallback(
    (v: T) => {
      const next = JSON.stringify(v);
      setValue({ raw: next, v });
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        /* quota ou mode privé : l'état reste en mémoire */
      }
      window.dispatchEvent(new Event(LOCAL_EVENT));
    },
    [storageKey],
  );
  return [shown, set];
}

interface Timer {
  id: string;
  label: string;
  endsAt: number;
}
interface Note {
  id: string;
  text: string;
  done: boolean;
}
const isTimers = (v: unknown): v is Timer[] =>
  Array.isArray(v) &&
  v.length <= 6 &&
  v.every((t: Partial<Timer> | null) => !!t && typeof t.id === 'string' && typeof t.label === 'string' && typeof t.endsAt === 'number');
const isNotes = (v: unknown): v is Note[] =>
  Array.isArray(v) &&
  v.length <= MAX_NOTES &&
  v.every((n: Partial<Note> | null) => !!n && typeof n.id === 'string' && typeof n.text === 'string' && typeof n.done === 'boolean');

/** Fonctions d'écriture hors rendu : l'horloge locale n'est lue que lors d'un geste de la personne. */
function withTimer(timers: Timer[], minutes: number): Timer[] {
  const now = Date.now();
  return [
    ...timers.filter((t) => t.endsAt > now - 60_000),
    { id: `${now}-${minutes}`, label: `${minutes} min`, endsAt: now + minutes * 60_000 },
  ].slice(-6);
}
function withNote(notes: Note[], text: string): Note[] {
  return [...notes, { id: `${Date.now()}`, text, done: false }];
}

function fmt(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}
function until(ms: number): string {
  if (ms <= 0) return 'maintenant';
  const min = Math.round(ms / 60000);
  if (min < 60) return `dans ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `dans ${h} h ${String(min % 60).padStart(2, '0')}`;
  return `dans ${Math.floor(h / 24)} j`;
}

export function EnPartie({
  userId,
  links,
  event,
  departure,
  serverNow,
  density,
  reduceMotion,
  canAsk,
}: {
  userId: string;
  links: PocketLink[];
  event: PocketEvent | null;
  departure: { startsAt: string; serverName: string | null; regionLabel: string } | null;
  serverNow: string;
  density: 'detailed' | 'compact';
  reduceMotion: boolean | null;
  canAsk: boolean;
}) {
  // Horloge calée sur le serveur : un téléphone mal réglé ne fausse pas les comptes à rebours des opérations.
  const skew = useRef(0);
  const [clock, setClock] = useState(() => ({ server: new Date(serverNow).getTime(), local: new Date(serverNow).getTime() }));
  useEffect(() => {
    skew.current = new Date(serverNow).getTime() - Date.now();
    const id = setInterval(() => setClock({ server: Date.now() + skew.current, local: Date.now() }), 1000);
    return () => clearInterval(id);
  }, [serverNow]);
  const tick = clock.server;

  const [timers, setTimers] = useLocal<Timer[]>(key(userId, 'timers'), [], isTimers);
  const [notes, setNotes] = useLocal<Note[]>(key(userId, 'notes'), [], isNotes);
  const [draft, setDraft] = useState('');
  const [custom, setCustom] = useState('');
  const [awake, setAwake] = useState(false);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);
  const alerted = useRef(new Set<string>());

  // Signal discret à la fin d'un minuteur : vibration si disponible (jamais de son imposé, jamais de notification système).
  useEffect(() => {
    for (const t of timers) {
      if (t.endsAt <= clock.local && !alerted.current.has(t.id)) {
        alerted.current.add(t.id);
        if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
      }
    }
  }, [clock, timers]);

  const wakeOk = useSyncExternalStore(
    noopSubscribe,
    () => 'wakeLock' in navigator,
    () => true,
  );
  useEffect(() => {
    if (!wakeOk) return;
    const api = navigator.wakeLock;
    if (!awake) {
      void lock.current?.release().catch(() => undefined);
      lock.current = null;
      return;
    }
    const grab = () =>
      api
        .request('screen')
        .then((l) => (lock.current = l))
        .catch(() => setAwake(false));
    void grab();
    const again = () => {
      if (document.visibilityState === 'visible') void grab();
    };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [awake, wakeOk]);

  const addTimer = (minutes: number) => setTimers(withTimer(timers, minutes));
  const customMinutes = /^\d{1,3}$/.test(custom.trim()) ? Number(custom.trim()) : 0;
  const customOk = customMinutes >= 1 && customMinutes <= 600;
  const doneCount = notes.filter((n) => n.done).length;
  const addNote = () => {
    const text = draft.trim().slice(0, 120);
    if (!text || notes.length >= MAX_NOTES) return;
    setNotes(withNote(notes, text));
    setDraft('');
  };

  const eventMs = event ? new Date(event.startsAt).getTime() - tick : null;
  const depMs = departure ? new Date(departure.startsAt).getTime() - tick : null;
  const compact = density === 'compact';
  const gap = compact ? 'gap-3' : 'gap-4';
  const motion = reduceMotion === true ? '' : 'transition-colors';

  return (
    <div className={`mx-auto grid max-w-3xl ${gap} pb-8`} data-reduce-motion={reduceMotion === true ? 'true' : undefined}>
      <section
        aria-labelledby="ep-now"
        className={`card pk-bg ${awake ? 'pk-nuit' : 'pk-cabine'} flex flex-wrap items-center justify-between gap-3 p-4`}
      >
        <div>
          <h2 id="ep-now" className="eyebrow">
            Heure du clan (Paris)
          </h2>
          <p className="stat-num mt-1 tabular-nums" aria-live="off">
            {new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(
              tick,
            )}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={awake}
          disabled={!wakeOk}
          onClick={() => setAwake((a) => !a)}
          className={`btn min-h-12 ${awake ? 'btn-primary' : ''}`}
        >
          {wakeOk ? (awake ? 'Écran maintenu allumé' : 'Garder l’écran allumé') : 'Écran allumé indisponible'}
        </button>
      </section>

      {(event ?? departure) && (
        <section aria-labelledby="ep-next" className="card p-4">
          <h2 id="ep-next" className="eyebrow">
            À venir
          </h2>
          <ul className="mt-2 space-y-3">
            {departure && depMs !== null && (
              <li className="flex items-baseline justify-between gap-3">
                <span>
                  <span className="block font-medium">Départ collectif</span>
                  <span className="block text-sm text-dim">
                    {departure.serverName ?? 'Serveur à déterminer'} · {departure.regionLabel}
                  </span>
                </span>
                <span className="stat-num shrink-0 text-xl tabular-nums" title={until(depMs)}>
                  {depMs > 0 ? fmt(depMs) : 'En cours'}
                </span>
              </li>
            )}
            {event && eventMs !== null && (
              <li className="flex items-baseline justify-between gap-3">
                <span>
                  <Link href={`/operations?op=${event.id}`} className="block min-h-11 py-2 font-medium underline-offset-2 hover:underline">
                    {event.title}
                  </Link>
                  <span className="block text-sm text-dim">
                    {event.myResponse ? `Votre réponse : ${RESPONSE_FR[event.myResponse] ?? event.myResponse}` : 'Pas encore de réponse'}
                  </span>
                </span>
                <span className="stat-num shrink-0 text-xl tabular-nums">{eventMs > 0 ? fmt(eventMs) : 'En cours'}</span>
              </li>
            )}
          </ul>
        </section>
      )}

      <section aria-labelledby="ep-timers" className="card p-4">
        <h2 id="ep-timers" className="eyebrow flex items-center gap-2">
          <GameIcon id={POCKET_ICON.timer} size={24} />
          Minuteurs
        </h2>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {PRESETS.map((m) => (
            <button key={m} type="button" className={`btn min-h-14 text-base ${motion}`} onClick={() => addTimer(m)}>
              {m} min
            </button>
          ))}
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!customOk) return;
            addTimer(customMinutes);
            setCustom('');
          }}
        >
          <label className="sr-only" htmlFor="ep-custom">
            Durée personnalisée en minutes
          </label>
          <input
            id="ep-custom"
            className="input min-h-12 flex-1"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={3}
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))}
            placeholder="Autre durée (1 à 600 min)"
          />
          <button type="submit" className="btn min-h-12" disabled={!customOk}>
            Lancer
          </button>
        </form>
        {timers.length > 0 && (
          <ul className="mt-3 space-y-2">
            {timers.map((t) => {
              const left = t.endsAt - clock.local;
              return (
                <li key={t.id} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line bg-panel-2 px-3">
                  <span className="text-sm text-dim">{t.label}</span>
                  <span className={`stat-num text-xl tabular-nums ${left <= 0 ? 'u-text' : ''}`} role="timer">
                    {left > 0 ? fmt(left) : 'Terminé'}
                  </span>
                  <button
                    type="button"
                    className="btn min-h-11"
                    aria-label={`Supprimer le minuteur ${t.label}`}
                    onClick={() => setTimers(timers.filter((x) => x.id !== t.id))}
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted">
          Les minuteurs restent sur cet appareil. Le téléphone vibre à la fin si votre navigateur le permet.
        </p>
      </section>

      <section aria-labelledby="ep-notes" className="card p-4">
        <h2 id="ep-notes" className="eyebrow flex items-center gap-2">
          <GameIcon id={POCKET_ICON.notes} size={24} />
          Aide-mémoire
        </h2>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addNote();
          }}
        >
          <label className="sr-only" htmlFor="ep-note">
            Nouvelle ligne
          </label>
          <input
            id="ep-note"
            className="input min-h-12 flex-1"
            value={draft}
            maxLength={120}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ex. clé rouge, sac plein"
          />
          <button type="submit" className="btn btn-primary min-h-12" disabled={draft.trim() === '' || notes.length >= MAX_NOTES}>
            Ajouter
          </button>
        </form>
        {notes.length > 0 && (
          <ul className="mt-3 space-y-1">
            {notes.map((n) => (
              <li key={n.id} className="flex items-center gap-2">
                <label className="flex min-h-12 flex-1 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={n.done}
                    onChange={() => setNotes(notes.map((x) => (x.id === n.id ? { ...x, done: !x.done } : x)))}
                  />
                  <span className={n.done ? 'text-muted line-through' : ''}>{n.text}</span>
                </label>
                <button
                  type="button"
                  className="btn min-h-11"
                  aria-label={`Supprimer « ${n.text} »`}
                  onClick={() => setNotes(notes.filter((x) => x.id !== n.id))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        {notes.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-dim" aria-live="polite">
              {doneCount} sur {notes.length} cochée{doneCount > 1 ? 's' : ''}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn min-h-11"
                disabled={doneCount === 0}
                onClick={() => setNotes(notes.map((x) => ({ ...x, done: false })))}
              >
                Tout décocher
              </button>
              <button
                type="button"
                className="btn min-h-11"
                disabled={doneCount === 0}
                onClick={() => setNotes(notes.filter((x) => !x.done))}
              >
                Effacer les cochées
              </button>
            </div>
          </div>
        )}
        <p className="mt-2 text-xs text-muted">
          Écrit seulement sur cet appareil ; effacé à la déconnexion. Ne notez ni mot de passe ni donnée privée.
        </p>
      </section>

      <section aria-label="Recherche universelle" className="grid gap-1">
        <QuickNavButton />
        <p className="text-xs text-muted">Pages, fiches de l’encyclopédie, opérations et membres, selon vos droits.</p>
      </section>

      {canAsk && (
        <form action="/zobium-intelligence" method="get" className="card p-4" role="search">
          <label htmlFor="ep-q" className="eyebrow">
            Question rapide
          </label>
          <div className="mt-3 flex gap-2">
            <input id="ep-q" name="q" className="input min-h-12 flex-1" maxLength={200} placeholder="Ex. meilleur fusil à 200 000 $" />
            <button type="submit" className="btn btn-primary min-h-12">
              Demander
            </button>
          </div>
        </form>
      )}

      {links.length > 0 && (
        <nav aria-label="Accès rapides" className="grid grid-cols-2 gap-2">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={`btn min-h-14 justify-center text-center text-base ${motion}`}>
              {l.label}
            </Link>
          ))}
        </nav>
      )}

      <section aria-labelledby="ep-install" className="card pk-bg pk-installer p-4">
        <h2 id="ep-install" className="eyebrow flex items-center gap-2">
          <GameIcon id={POCKET_ICON.install} size={24} />
          Application
        </h2>
        <div className="mt-2">
          <InstallApp />
        </div>
      </section>
    </div>
  );
}
