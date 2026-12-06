/**
 * Administrateurs principaux (hors hiérarchie, TOUTES les permissions du site et du bot).
 *
 * Source UNIQUE de vérité : la configuration serveur (variables d'environnement). Aucune base de données, aucune route API,
 * aucune interface ne lit ni n'écrit cette liste : elle ne peut être modifiée que par quelqu'un qui contrôle le déploiement.
 *
 *  - `ADMIN_DISCORD_USER_IDS` : identifiants Discord séparés par des virgules (recommandé) ;
 *  - `ADMIN_DISCORD_USER_ID`  : ancienne variable (un seul identifiant), toujours acceptée seule.
 *
 * Si les DEUX sont renseignées, `ADMIN_DISCORD_USER_IDS` fait foi et l'ancienne est IGNORÉE (jamais d'union silencieuse : retirer
 * quelqu'un de la liste ne doit pas laisser un privilège caché dans une ancienne variable). Le diagnostic `doctor` le signale.
 *
 * Être listé ne suffit jamais : l'appartenance au serveur Discord est vérifiée à chaque connexion et à chaque requête
 * (voir `access/resolve.ts`) ; un administrateur qui a quitté le serveur n'a plus aucun droit.
 */

/** Nombre maximal d'administrateurs principaux (la liste doit rester restreinte). */
export const MAX_PRINCIPAL_ADMINS = 20;

export type PrincipalAdminsSource = 'list' | 'legacy' | 'none';

export interface PrincipalAdminsResolution {
  /** Identifiants valides, sans doublon, dans l'ordre de saisie. */
  ids: string[];
  source: PrincipalAdminsSource;
  /** `true` si l'ancienne variable est renseignée MAIS ignorée parce que la nouvelle l'est aussi. */
  legacyIgnored: boolean;
  /** Problèmes de format. Jamais de valeur reçue dans ces messages (seulement des noms de variables et des rangs). */
  issues: string[];
}

const SNOWFLAKE = /^\d{17,20}$/;

function clean(v: string | undefined): string | undefined {
  return v === undefined || v.trim() === '' ? undefined : v.trim();
}

/** Lit la configuration des administrateurs principaux (fonction pure, utilisée par la configuration et par le diagnostic). */
export function resolvePrincipalAdmins(env: {
  ADMIN_DISCORD_USER_IDS?: string | undefined;
  ADMIN_DISCORD_USER_ID?: string | undefined;
}): PrincipalAdminsResolution {
  const list = clean(env.ADMIN_DISCORD_USER_IDS);
  const legacy = clean(env.ADMIN_DISCORD_USER_ID);
  const issues: string[] = [];

  if (list !== undefined) {
    const ids: string[] = [];
    const items = list.split(',').map((s) => s.trim());
    items.forEach((item, i) => {
      if (item === '') return; // virgule finale ou doublée : tolérée
      if (!SNOWFLAKE.test(item)) {
        issues.push(`ADMIN_DISCORD_USER_IDS : l’élément n° ${i + 1} n’est pas un identifiant Discord valide (17 à 20 chiffres)`);
      } else if (!ids.includes(item)) {
        ids.push(item);
      }
    });
    if (ids.length === 0 && issues.length === 0) issues.push('ADMIN_DISCORD_USER_IDS : aucun identifiant');
    if (ids.length > MAX_PRINCIPAL_ADMINS)
      issues.push(`ADMIN_DISCORD_USER_IDS : ${MAX_PRINCIPAL_ADMINS} administrateurs principaux au maximum`);
    return { ids: issues.length ? [] : ids, source: 'list', legacyIgnored: legacy !== undefined, issues };
  }

  if (legacy !== undefined) {
    if (!SNOWFLAKE.test(legacy)) {
      issues.push('ADMIN_DISCORD_USER_ID : identifiant Discord invalide (17 à 20 chiffres)');
      return { ids: [], source: 'legacy', legacyIgnored: false, issues };
    }
    return { ids: [legacy], source: 'legacy', legacyIgnored: false, issues };
  }
  return { ids: [], source: 'none', legacyIgnored: false, issues };
}

/**
 * `true` si `discordId` figure dans la liste. Comparaison exacte de chaînes (snowflakes) ; une liste vide ne correspond à personne.
 * ATTENTION : ne vérifie PAS l'appartenance au serveur — l'appelant l'a déjà exigée (`resolveAccess`, connexion, profil).
 */
export function isPrincipalAdmin(admins: readonly string[], discordId: string): boolean {
  return discordId !== '' && admins.includes(discordId);
}
