'use client';

import type { ReactNode } from 'react';
import { purgeLocalPrivateData } from './pwa-register';

/** Formulaire de déconnexion : purge d'abord les caches et données locales privées de l'appareil, puis envoie le formulaire. */
export function LogoutFormShell({ csrf, children }: { csrf: string; children: ReactNode }) {
  return (
    <form method="post" action="/api/auth/logout" onSubmit={purgeLocalPrivateData}>
      <input type="hidden" name="csrf" value={csrf} />
      {children}
    </form>
  );
}
