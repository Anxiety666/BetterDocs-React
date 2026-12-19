'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

/**
 * Préférences de navigation PRIVÉES. Les pages récentes restent propres au navigateur (`localStorage`, jamais envoyées au serveur) ;
 * les FAVORIS sont conservés entre appareils (phase 13.5) : le navigateur les garde pour l'affichage immédiat, et le serveur
 * (`IdentityProfile.prefs.shortcuts`, `PUT /api/identity/prefs`) fait foi à l'ouverture d'une page (`PrefsSeed`).
 * Elles ne donnent aucun droit : chaque page reste contrôlée côté serveur, et l'affichage ne retient que les pages que le menu autorise.
 */
export interface NavPrefs {
  pins: string[];
  recents: string[];
}
const MAX_PINS = 12;
const MAX_RECENTS = 6;
const EMPTY: NavPrefs = { pins: [], recents: [] };
const EVENT = 'robrun:navprefs';
const keyOf = (userId: string) => `robrun.nav.v1.${userId}`;
const cache = new Map<string, { raw: string | null; value: NavPrefs }>();

const isHref = (v: unknown): v is string => typeof v === 'string' && /^\/[a-z0-9/_-]{0,80}$/i.test(v);
const clean = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter(isHref))] : []);

function read(userId: string): NavPrefs {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(keyOf(userId));
  } catch {
    return EMPTY;
  }
  const hit = cache.get(userId);
  if (hit?.raw === raw) return hit.value;
  let value = EMPTY;
  if (raw) {
    try {
      const p = JSON.parse(raw) as Partial<NavPrefs>;
      value = { pins: clean(p.pins).slice(0, MAX_PINS), recents: clean(p.recents).slice(0, MAX_RECENTS) };
    } catch {
      value = EMPTY;
    }
  }
  cache.set(userId, { raw, value });
  return value;
}

function write(userId: string, next: NavPrefs) {
  try {
    window.localStorage.setItem(keyOf(userId), JSON.stringify(next));
  } catch {
    /* stockage indisponible (navigation privée) : les préférences restent simplement vides */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Écrit les favoris reçus du serveur (appareil différent) dans le navigateur ; ne notifie pas le serveur. */
export function adoptServerPins(userId: string, pins: string[]) {
  const cur = read(userId);
  const next = clean(pins).slice(0, MAX_PINS);
  if (next.join('|') === cur.pins.join('|')) return;
  write(userId, { ...cur, pins: next });
}
export function localPins(userId: string): string[] {
  return read(userId).pins;
}
let pinSync: ((pins: string[]) => void) | null = null;
/** Enregistré par `PrefsSeed` : reçoit chaque nouvelle liste de favoris pour la conserver côté serveur. */
export function setPinSync(fn: ((pins: string[]) => void) | null) {
  pinSync = fn;
}

export function useNavPrefs(userId: string) {
  const subscribe = useCallback((cb: () => void) => {
    window.addEventListener(EVENT, cb);
    window.addEventListener('storage', cb);
    return () => {
      window.removeEventListener(EVENT, cb);
      window.removeEventListener('storage', cb);
    };
  }, []);
  const prefs = useSyncExternalStore(
    subscribe,
    () => read(userId),
    () => EMPTY,
  );
  const togglePin = useCallback(
    (href: string) => {
      const cur = read(userId);
      const pins = cur.pins.includes(href) ? cur.pins.filter((h) => h !== href) : [...cur.pins, href].slice(-MAX_PINS);
      write(userId, { ...cur, pins });
      pinSync?.(pins);
    },
    [userId],
  );
  const clearRecents = useCallback(() => write(userId, { ...read(userId), recents: [] }), [userId]);
  return { ...prefs, togglePin, clearRecents };
}

/** Mémorise la page courante comme « récente » (une seule fois par page affichée). */
export function useRecordVisit(userId: string, href: string, allowed: boolean) {
  useEffect(() => {
    if (!allowed || !isHref(href)) return;
    const cur = read(userId);
    if (cur.recents[0] === href) return;
    write(userId, { ...cur, recents: [href, ...cur.recents.filter((h) => h !== href)].slice(0, MAX_RECENTS) });
  }, [userId, href, allowed]);
}
