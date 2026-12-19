'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Enregistre le service worker (production seulement : en développement il masquerait les modifications ; `localStorage['robrun.pwa.dev']='1'`
 * l'active pour un essai). Le service worker ne met en cache que des ressources statiques publiques (voir public/sw.js).
 */
export function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let dev = false;
    try {
      dev = localStorage.getItem('robrun.pwa.dev') === '1';
    } catch {
      /* stockage indisponible */
    }
    if (process.env.NODE_ENV !== 'production' && !dev) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
  }, []);
  return null;
}

/** À la déconnexion : ordre de purge au service worker et effacement des données locales du mode En partie (Safari ignore Clear-Site-Data). */
export function purgeLocalPrivateData(): void {
  try {
    if ('serviceWorker' in navigator) navigator.serviceWorker.controller?.postMessage({ type: 'purge' });
    if (typeof caches !== 'undefined')
      void caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('rr-')).map((n) => caches.delete(n))));
    for (const k of Object.keys(localStorage))
      if (k.startsWith('robrun.enpartie.') || k.startsWith('robrun.nav.v1.')) localStorage.removeItem(k);
  } catch {
    /* rien à purger */
  }
}

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallMode = 'unknown' | 'installed' | 'ios' | 'other';
const noopSubscribe = () => () => undefined;
function detectMode(): InstallMode {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return standalone ? 'installed' : ios ? 'ios' : 'other';
}

/** Bouton « Installer l'application » : invite native (Android/Chrome) ou consigne pas à pas (iPhone/iPad, Safari). */
export function InstallApp() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const detected = useSyncExternalStore(noopSubscribe, detectMode, (): InstallMode => 'unknown');
  const mode: InstallMode = installed ? 'installed' : detected;
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', on);
    const done = () => setInstalled(true);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('beforeinstallprompt', on);
      window.removeEventListener('appinstalled', done);
    };
  }, []);
  if (mode === 'unknown') return null;
  if (mode === 'installed') return <p className="text-sm text-muted">Application installée sur cet appareil.</p>;
  if (event)
    return (
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          void event.prompt().then(() => setEvent(null));
        }}
      >
        Installer l’application
      </button>
    );
  if (mode === 'ios')
    return (
      <p className="text-sm text-muted">
        Pour installer : touchez <strong>Partager</strong> dans Safari, puis <strong>Sur l’écran d’accueil</strong>.
      </p>
    );
  return (
    <p className="text-sm text-muted">
      Pour installer : ouvrez le menu de votre navigateur, puis <strong>Installer l’application</strong> ou{' '}
      <strong>Ajouter à l’écran d’accueil</strong>.
    </p>
  );
}
