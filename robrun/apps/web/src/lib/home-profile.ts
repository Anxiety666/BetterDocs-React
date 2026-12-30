import type { PermissionKey } from '@robrun/core';
import { visibleRoutes } from './routes';

export type HomeProfile = 'member' | 'staff';

/** Profil d'accueil d'après les droits (jamais d'après un nom de rôle) : les responsables ont l'accès à l'administration. */
export function homeProfile(perms: ReadonlySet<PermissionKey>): HomeProfile {
  return perms.has('admin.access') ? 'staff' : 'member';
}

/** Actions fréquentes proposées aux responsables : seulement des pages que leurs droits leur ouvrent déjà. */
const STAFF_ACTIONS: { href: string; label: string; hint: string }[] = [
  { href: '/admin/operations', label: 'Planifier une opération', hint: 'Créer ou modifier un rendez-vous' },
  { href: '/membres', label: 'Retrouver un membre', hint: 'Rôle, pseudo et profil' },
  { href: '/admin/annonces', label: 'Publier une annonce', hint: 'Informer le clan' },
  { href: '/admin/automatisation', label: 'Messages automatiques', hint: 'Voir, activer ou suspendre' },
  { href: '/admin/discord', label: 'Écrire sur Discord', hint: 'Centre de messages d’El Zobbot' },
  { href: '/admin/autopilot', label: 'Installer l’autopilote', hint: 'Mise en service guidée' },
  { href: '/admin/serveur', label: 'Gérer le serveur', hint: 'Rôles, salons, tickets' },
  { href: '/admin/sante', label: 'Santé du site', hint: 'Bot, base et sauvegardes' },
];

export function staffActions(perms: ReadonlySet<PermissionKey>, max = 4) {
  const ok = new Set(visibleRoutes(perms).map((r) => r.href));
  return STAFF_ACTIONS.filter((a) => ok.has(a.href)).slice(0, max);
}
