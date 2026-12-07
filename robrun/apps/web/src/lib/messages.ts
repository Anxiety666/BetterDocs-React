/** Messages d'erreur affichables. Les codes de l'URL sont mappés via une liste blanche : jamais de texte reflété. */
export const LOGIN_ERRORS: Record<string, string> = {
  annule: 'La connexion Discord a été annulée.',
  'state-invalide': 'La demande de connexion a expiré ou est invalide. Veuillez réessayer.',
  'discord-indisponible': 'Discord est momentanément injoignable. Veuillez réessayer dans quelques instants.',
  'echec-connexion': 'La connexion a échoué. Veuillez réessayer.',
  'trop-de-requetes': 'Trop de tentatives. Patientez une minute avant de réessayer.',
  'session-expiree': 'Votre session a expiré. Reconnectez-vous.',
};

export const DENIED_REASONS: Record<string, { title: string; text: string }> = {
  'hors-serveur': {
    title: 'Réservé aux membres',
    text: "Votre compte Discord n'est pas membre du serveur ROB RUN. Rejoignez le serveur puis reconnectez-vous.",
  },
  'aucune-permission': {
    title: 'Aucun accès accordé',
    text: "Vous êtes bien membre du serveur, mais aucun de vos rôles ne donne accès à l'espace privé. Contactez un administrateur.",
  },
  'donnees-effacees': {
    title: 'Données effacées',
    text: "Vos données ont été effacées à votre demande : l'accès au site est désactivé pour ce compte. Pour le réactiver, contactez l'éditeur (voir la politique de confidentialité).",
  },
  'permission-insuffisante': {
    title: 'Permission insuffisante',
    text: "Vos rôles actuels ne vous permettent pas d'accéder à cette page.",
  },
  'verification-impossible': {
    title: 'Vérification impossible',
    text: "Vos permissions n'ont pas pu être vérifiées auprès de Discord. Par sécurité, l'accès est suspendu. Réessayez dans quelques instants.",
  },
};
export const DEFAULT_DENIED = { title: 'Accès refusé', text: "Vous n'avez pas accès à cette ressource." };
