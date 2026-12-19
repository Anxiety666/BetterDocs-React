'use client';

import { useEffect, useRef } from 'react';
import { api } from '@/lib/client-api';
import { adoptServerPins, localPins, setPinSync } from '@/lib/nav-prefs';

export interface SeedPrefs {
  shortcuts: string[];
  density: 'compact' | 'detailed';
  reduceMotion: boolean | null;
}

/** Applique les préférences personnelles conservées côté serveur (présentation, animations, favoris) à ce navigateur. N'affiche rien. */
export function applyPrefsToDocument(p: Pick<SeedPrefs, 'density' | 'reduceMotion'>) {
  const root = document.documentElement;
  root.dataset.density = p.density;
  if (p.reduceMotion === true) root.dataset.motion = 'reduce';
  else delete root.dataset.motion;
}

export function PrefsSeed({ userId, prefs, csrf }: { userId: string; prefs: SeedPrefs; csrf: string }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    applyPrefsToDocument(prefs);
    if (prefs.shortcuts.length > 0) adoptServerPins(userId, prefs.shortcuts);
    else if (localPins(userId).length > 0) void api('/api/identity/prefs', csrf, { method: 'PUT', json: { shortcuts: localPins(userId) } });
    setPinSync((pins) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void api('/api/identity/prefs', csrf, { method: 'PUT', json: { shortcuts: pins } }), 500);
    });
    return () => {
      setPinSync(null);
      if (timer.current) clearTimeout(timer.current);
    };
    // Les préférences initiales viennent du serveur à chaque navigation : on les réapplique quand elles changent.
  }, [userId, csrf, prefs.density, prefs.reduceMotion, prefs.shortcuts.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
