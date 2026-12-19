'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InstallApp } from '../pwa-register';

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

const PRESETS = [5, 10, 15, 30] as const;
const MAX_NOTES = 12;
const key = (userId: string, name: string) => `robrun.enpartie.${userId}.${name}`;

/** Lecture/écriture tolérantes : un stockage indisponible ou altéré ne casse jamais l'écran (le contenu reste sur l'appareil). */
function useLocal<T>(storageKey: string, initial: T, valid: (v: unknown) => v is T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (valid(parsed)) setValue(parsed);
      }
    } catch {
      /* ignoré */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lecture unique au montage
  }, [storageKey]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        localStorage.setItem(storageKey, JSON.stringify(v));
      } catch {
        /* quota ou mode privé : l'état reste en mémoire */
      }
    },
    [storageKey],
  );
  return [value, set];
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
  v.every((t) => t && typeof t.id === 'string' && typeof t.label === 'string' && typeof t.endsAt === 'number');
const isNotes = (v: unknown): v is Note[] =>
  Array.isArray(v) &&
  v.length <= MAX_NOTES &&
  v.every((n) => n && typeof n.id === 'string' && typeof n.text === 'string' && typeof n.done === 'boolean');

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
  const skew = useMemo(() => new Date(serverNow).getTime() - Date.now(), [serverNow]);
  const [tick, setTick] = useState(() => Date.now() + skew);
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now() + skew), 1000);
    return () => clearInterval(id);
  }, [skew]);

  const [timers, setTimers] = useLocal<Timer[]>(key(userId, 'timers'), [], isTimers);
  const [notes, setNotes] = useLocal<Note[]>(key(userId, 'notes'), [], isNotes);
  const [draft, setDraft] = useState('');
  const [awake, setAwake] = useState(false);
  const [wakeOk, setWakeOk] = useState(true);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);
  const alerted = useRef(new Set<string>());

  // Signal discret à la fin d'un minuteur : vibration si disponible (jamais de son imposé, jamais de notification système).
  useEffect(() => {
    for (const t of timers) {
      if (t.endsAt <= Date.now() && !alerted.current.has(t.id)) {
        alerted.current.add(t.id);
        navigator.vibrate?.([200, 100, 200]);
      }
    }
  }, [tick, timers]);

  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (!nav.wakeLock) {
      setWakeOk(false);
      return;
    }
    if (!awake) {
      void lock.current?.release().catch(() => undefined);
      lock.current = null;
      return;
    }
    const grab = () =>
      nav
        .wakeLock!.request('screen')
        .then((l) => (lock.current = l))
        .catch(() => setAwake(false));
    void grab();
    const again = () => document.visibilityState === 'visible' && awake && void grab();
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [awake]);

  const addTimer = (minutes: number) => {
    const id = `${Date.now()}-${minutes}`;
    setTimers(
      [
        ...timers.filter((t) => t.endsAt > Date.now() - 60_000),
        { id, label: `${minutes} min`, endsAt: Date.now() + minutes * 60_000 },
      ].slice(-6),
    );
  };
  const addNote = () => {
    const text = draft.trim().slice(0, 120);
    if (!text || notes.length >= MAX_NOTES) return;
    setNotes([...notes, { id: `${Date.now()}`, text, done: false }]);
    setDraft('');
  };

  const eventMs = event ? new Date(event.startsAt).getTime() - tick : null;
  const depMs = departure ? new Date(departure.startsAt).getTime() - tick : null;
  const compact = density === 'compact';
  const gap = compact ? 'gap-3' : 'gap-4';
  const motion = reduceMotion === true ? '' : 'transition-colors';

  return (
    <div className={`mx-auto grid max-w-3xl ${gap} pb-8`} data-reduce-motion={reduceMotion === true ? 'true' : undefined}>
      <section aria-labelledby="ep-now" className="card flex flex-wrap items-center justify-between gap-3 p-4">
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

      {(event || departure) && (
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
                    {event.myResponse ? `Votre réponse : ${event.myResponse}` : 'Pas encore de réponse'}
                  </span>
                </span>
                <span className="stat-num shrink-0 text-xl tabular-nums">{eventMs > 0 ? fmt(eventMs) : 'En cours'}</span>
              </li>
            )}
          </ul>
        </section>
      )}

      <section aria-labelledby="ep-timers" className="card p-4">
        <h2 id="ep-timers" className="eyebrow">
          Minuteurs
        </h2>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {PRESETS.map((m) => (
            <button key={m} type="button" className={`btn min-h-14 text-base ${motion}`} onClick={() => addTimer(m)}>
              {m} min
            </button>
          ))}
        </div>
        {timers.length > 0 && (
          <ul className="mt-3 space-y-2">
            {timers.map((t) => {
              const left = t.endsAt - tick;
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
        <h2 id="ep-notes" className="eyebrow">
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
          <button type="submit" className="btn btn-primary min-h-12" disabled={!draft.trim() || notes.length >= MAX_NOTES}>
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
        <p className="mt-2 text-xs text-muted">
          Écrit seulement sur cet appareil ; effacé à la déconnexion. Ne notez ni mot de passe ni donnée privée.
        </p>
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

      <section aria-labelledby="ep-install" className="card p-4">
        <h2 id="ep-install" className="eyebrow">
          Application
        </h2>
        <div className="mt-2">
          <InstallApp />
        </div>
      </section>
    </div>
  );
}
