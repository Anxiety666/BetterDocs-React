import type { PermissionKey } from '@robrun/core';
import { visibleRoutes } from './routes';

export type HomeProfile = 'member' | 'officer' | 'staff';

/**
 * Profil d'accueil d'après les droits (jamais d'après un nom de rôle) : « staff » = accès à l'administration ;
 * « officer » = organise des opérations sans accès à l'administration ; sinon « member » (membres et recrues).
 */
export function homeProfile(perms: ReadonlySet<PermissionKey>): HomeProfile {
  if (perms.has('admin.access')) return 'staff';
  return perms.has('events.update') || perms.has('events.create') ? 'officer' : 'member';
}

/** Actions fréquentes des officiers (pages du clan que leurs droits leur ouvrent déjà). */
const OFFICER_ACTIONS: { href: string; label: string; hint: string }[] = [
  { href: '/commandement', label: 'Préparer les opérations', hint: 'Plans, escouades et briefings' },
  { href: '/operations', label: 'Opérations à venir', hint: 'Rendez-vous et réponses' },
  { href: '/membres', label: 'Retrouver un membre', hint: 'Rôle, pseudo et profil' },
  { href: '/finances', label: 'Finances du clan', hint: 'Ce qui a été rapporté et dépensé' },
  { href: '/classement', label: 'Classement', hint: 'Qui rapporte le plus au clan' },
];

export function officerActions(perms: ReadonlySet<PermissionKey>, max = 4) {
  const ok = new Set(visibleRoutes(perms).map((r) => r.href));
  return OFFICER_ACTIONS.filter((a) => ok.has(a.href)).slice(0, max);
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
