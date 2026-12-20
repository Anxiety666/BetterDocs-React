/**
 * Architecture Web Push (phase 13.6.1) : **désactivée par défaut et non branchée**. Ce module ne contient que la politique pure
 * (interrupteur, hôtes de remise admissibles, charge utile générique). Il n'ouvre aucun hôte réseau, ne stocke aucun abonnement,
 * n'envoie rien : le service worker ne gère toujours aucun événement `push`. Voir `docs/ARCHITECTURE-WEB-PUSH-13-6-1.md`.
 */

/** Interrupteur : seulement la valeur exacte `on` active ; tout le reste (absent, vide, `true`, `1`) = désactivé. */
export function isWebPushEnabled(env: Readonly<Record<string, string | undefined>>): boolean {
  return env['WEB_PUSH'] === 'on';
}

/** Services de remise reconnus (aucun accès réseau n'est ouvert par ce dépôt : l'ouverture exige l'accord de l'utilisateur). */
export const PUSH_DELIVERY_HOSTS = ['fcm.googleapis.com', 'web.push.apple.com', 'updates.push.services.mozilla.com'] as const;

/** Un endpoint d'abonnement n'est admissible qu'en https, sans identifiants ni fragment, vers un hôte reconnu (anti-SSRF). */
export function isAcceptablePushEndpoint(raw: string): boolean {
  if (raw.length > 600) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.port) return false;
  return (PUSH_DELIVERY_HOSTS as readonly string[]).includes(u.hostname);
}

export type PushKind = 'operation_soon' | 'departure_soon' | 'reminder';

/** Charge utile GÉNÉRIQUE : jamais de titre, de nom, de montant ni d'identifiant ; le détail se charge après authentification. */
const GENERIC: Record<PushKind, { title: string; body: string; path: string }> = {
  operation_soon: { title: 'Opération du clan', body: 'Une opération commence bientôt.', path: '/en-partie' },
  departure_soon: { title: 'Départ collectif', body: 'Le départ du clan approche.', path: '/en-partie' },
  reminder: { title: 'Rappel', body: 'Vous avez un rappel du clan.', path: '/en-partie' },
};
export function genericPushPayload(kind: PushKind): { title: string; body: string; path: string } {
  return { ...GENERIC[kind] };
}
