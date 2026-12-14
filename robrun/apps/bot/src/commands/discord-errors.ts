/**
 * Explique en français une erreur renvoyée par Discord (ou par le réseau) à la personne qui a lancé la commande.
 * Ne révèle jamais de détail technique (identifiants, trace) : le détail va dans les journaux, jamais dans la réponse.
 */
export interface MaybeDiscordError {
  code?: unknown;
  status?: unknown;
  name?: unknown;
}

export function explainDiscordError(error: unknown): { title: string; message: string; retryable: boolean } {
  const e = (typeof error === 'object' && error !== null ? error : {}) as MaybeDiscordError;
  const code = typeof e.code === 'number' ? e.code : typeof e.code === 'string' ? Number(e.code) : NaN;
  const status = typeof e.status === 'number' ? e.status : NaN;
  if (code === 10062 || code === 10015 || code === 40060)
    return {
      title: 'Réponse expirée',
      message: 'Discord n’a plus cette interaction (trop ancienne, ou déjà traitée). Relancez la commande.',
      retryable: true,
    };
  if (code === 10003 || code === 10008)
    return {
      title: 'Salon ou message introuvable',
      message:
        'Le salon ou le message visé n’existe plus (supprimé ?). Vérifiez le salon choisi sur le site, dans Administration puis Configuration.',
      retryable: false,
    };
  if (code === 50001 || code === 50013 || status === 403)
    return {
      title: 'Droits insuffisants pour le bot',
      message:
        'Le bot n’a pas le droit d’agir dans ce salon (voir le salon, envoyer des messages, intégrer des liens). Un administrateur doit corriger ses permissions Discord.',
      retryable: false,
    };
  if (code === 50007)
    return {
      title: 'Messages privés fermés',
      message: 'Cette personne n’accepte pas les messages privés du serveur. Rien n’a été envoyé.',
      retryable: false,
    };
  if (status === 429)
    return {
      title: 'Discord demande de patienter',
      message: 'Trop de demandes en peu de temps : attendez quelques secondes puis recommencez.',
      retryable: true,
    };
  if (typeof status === 'number' && status >= 500)
    return {
      title: 'Discord est indisponible',
      message:
        'Discord rencontre un incident. Aucune modification n’a été enregistrée si vous n’avez pas vu de confirmation : réessayez dans quelques minutes.',
      retryable: true,
    };
  return {
    title: 'Erreur',
    message:
      'Une erreur est survenue. Aucune modification n’a été enregistrée si vous n’avez pas vu de confirmation. Réessayez dans un instant.',
    retryable: true,
  };
}
