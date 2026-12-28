/**
 * Explications en français des refus de Discord (phase 13.7.6) : ce qui ne fonctionne pas, pourquoi, comment résoudre.
 * Données pures, sans secret : le code Discord et le statut HTTP sont des identifiants techniques publics.
 */
export interface Explanation {
  what: string;
  why: string;
  how: string;
}

interface Entry extends Explanation {
  /** Code JSON Discord (`code`) et/ou statut HTTP couverts. */
  codes?: number[];
  statuses?: number[];
}

const ENTRIES: Entry[] = [
  {
    codes: [50001],
    what: 'Le bot ne voit pas ce salon.',
    why: 'Discord répond « accès manquant » : le rôle du bot n’a pas « Voir le salon », ou une règle du salon le lui retire.',
    how: 'Sur Discord : Paramètres du salon, puis Permissions. Ajoutez le rôle d’El Zobbot (ou le bot lui-même) avec « Voir le salon » et « Lire l’historique des messages ».',
  },
  {
    codes: [50013],
    what: 'Le bot n’a pas le droit d’effectuer cette action dans ce salon.',
    why: 'Discord répond « permissions manquantes ». Une règle propre au salon peut retirer un droit que le rôle du bot possède pourtant sur le serveur.',
    how: 'Sur Discord : Paramètres du salon, Permissions, rôle d’El Zobbot : autorisez « Envoyer des messages » (et « Intégrer des liens », « Joindre des fichiers » si besoin). Vérifiez aussi la catégorie parente.',
  },
  {
    codes: [160002],
    what: 'La réponse est refusée.',
    why: 'Pour répondre à un message, le bot doit pouvoir lire l’historique du salon.',
    how: 'Accordez « Lire l’historique des messages » au rôle du bot dans ce salon.',
  },
  {
    codes: [10003],
    what: 'Le salon n’existe plus.',
    why: 'Il a été supprimé sur Discord, ou l’identifiant ne correspond pas au serveur configuré.',
    how: 'Actualisez la liste des salons ; vérifiez que le site et le bot visent bien le serveur de test.',
  },
  {
    codes: [10008],
    what: 'Le message n’existe plus.',
    why: 'Il a été supprimé sur Discord entre-temps.',
    how: 'Actualisez le salon ; rien d’autre n’est à faire.',
  },
  {
    codes: [50035],
    what: 'Discord a refusé le contenu du message.',
    why: 'Un champ dépasse une limite (texte, titre ou description d’embed, nombre de boutons, durée de sondage) ou une valeur est invalide.',
    how: 'Raccourcissez le texte ou l’embed ; l’aperçu indique les limites. Le brouillon est conservé.',
  },
  {
    codes: [50006],
    what: 'Le message est vide.',
    why: 'Discord refuse un message sans texte, sans embed et sans pièce jointe.',
    how: 'Ajoutez du texte, un embed ou un fichier.',
  },
  {
    codes: [40005, 50045],
    what: 'Une pièce jointe est trop volumineuse pour ce serveur.',
    why: 'Discord limite la taille des fichiers selon le niveau du serveur (8 Mo en général).',
    how: 'Réduisez le fichier (compression, plus petite image) ou retirez-le.',
  },
  {
    codes: [50046],
    what: 'Le type de fichier est refusé.',
    why: 'Discord ne reconnaît pas ce format comme une pièce jointe valide.',
    how: 'Utilisez PNG, JPEG, WebP, GIF, PDF ou un fichier texte.',
  },
  {
    codes: [200000, 200001, 240000],
    what: 'Le message a été bloqué par la modération automatique de Discord.',
    why: 'Une règle AutoMod (mots interdits, liens suspects, filtre de liens nuisibles) a intercepté ce contenu.',
    how: 'Modifiez le texte ou les liens. Pour exempter le bot : Paramètres du serveur, Modération automatique, ajoutez le rôle du bot aux exceptions.',
  },
  {
    codes: [50083, 50024, 50008],
    what: 'Ce type de salon ne peut pas recevoir ce message.',
    why: 'Le fil est archivé ou verrouillé, ou le salon n’est pas un salon textuel.',
    how: 'Rouvrez le fil sur Discord, ou choisissez un salon textuel.',
  },
  {
    codes: [30003],
    what: 'Le salon a déjà 50 messages épinglés.',
    why: 'Discord limite les épingles à 50 par salon.',
    how: 'Désépinglez un message ancien.',
  },
  {
    codes: [20016, 20028],
    what: 'Le mode lent du salon bloque l’envoi pour le moment.',
    why: 'Le salon impose un délai entre deux messages.',
    how: 'Patientez quelques secondes puis réessayez ; le brouillon est conservé.',
  },
  {
    codes: [130000, 40062],
    what: 'Discord est surchargé.',
    why: 'Discord limite temporairement les appels.',
    how: 'Patientez une minute puis réessayez ; aucun doublon ne sera créé.',
  },
  {
    statuses: [401],
    what: 'Discord refuse le jeton du bot.',
    why: 'Le jeton est absent, périmé ou a été régénéré dans le portail développeur.',
    how: 'Copiez le jeton actuel du bot (portail développeur Discord, onglet Bot) dans la variable DISCORD_BOT_TOKEN du site ET du bot, puis redémarrez les deux.',
  },
  {
    statuses: [403],
    what: 'Discord refuse l’action au bot.',
    why: 'Le bot n’a pas un droit nécessaire dans ce salon, ou son accès a été retiré.',
    how: 'Ouvrez le diagnostic du centre : il liste les droits manquants salon par salon.',
  },
  {
    statuses: [404],
    what: 'Discord ne trouve pas la ressource demandée.',
    why: 'Salon, message ou serveur supprimé, ou identifiant étranger au serveur configuré.',
    how: 'Actualisez ; vérifiez DISCORD_GUILD_ID dans la configuration.',
  },
  {
    statuses: [429],
    what: 'Discord demande de patienter.',
    why: 'Trop d’appels en peu de temps.',
    how: 'Patientez quelques secondes puis réessayez.',
  },
  {
    statuses: [500, 502, 503, 504],
    what: 'Discord rencontre un incident.',
    why: 'Panne ou maintenance de leur côté.',
    how: 'Réessayez dans quelques minutes (état : discordstatus.com). Rien n’est dupliqué : l’envoi est idempotent.',
  },
];

const FALLBACK: Explanation = {
  what: 'Discord a refusé l’opération.',
  why: 'Réponse inattendue de Discord.',
  how: 'Réessayez ; si le problème persiste, ouvrez le diagnostic du centre et transmettez le code affiché (sans aucun secret).',
};

/** Explication pour un couple (statut HTTP, code Discord). Le code Discord prime sur le statut. */
export function explainDiscordRefusal(status: number | null, discordCode: number | null | undefined): Explanation {
  if (typeof discordCode === 'number') {
    const byCode = ENTRIES.find((e) => e.codes?.includes(discordCode));
    if (byCode) return { what: byCode.what, why: byCode.why, how: byCode.how };
  }
  if (typeof status === 'number') {
    const byStatus = ENTRIES.find((e) => e.statuses?.includes(status));
    if (byStatus) return { what: byStatus.what, why: byStatus.why, how: byStatus.how };
  }
  return FALLBACK;
}

/** Explication d'un refus INTERNE du centre (avant tout appel à Discord). */
export function explainInternalRefusal(code: string): Explanation | null {
  switch (code) {
    case 'module_desactive':
      return {
        what: 'Le module est fermé.',
        why: 'L’envoi (ou la lecture) est désactivé dans les réglages du DISCORD CONTROL CENTER : il l’est par défaut.',
        how: 'Un administrateur disposant de « Réglages du centre Discord » l’active dans l’onglet Réglages.',
      };
    case 'membre_absent':
      return {
        what: 'Votre compte n’est pas reconnu sur le serveur Discord configuré.',
        why: 'Le site ne trouve pas votre identifiant parmi les membres du serveur de DISCORD_GUILD_ID.',
        how: 'Vérifiez que vous avez rejoint ce serveur avec ce compte, et que le site vise le bon serveur.',
      };
    case 'droit_discord_manquant':
      return {
        what: 'Vous n’avez pas ce droit sur Discord.',
        why: 'Le bot ne fait jamais ce que vous n’auriez pas le droit de faire vous-même sur Discord.',
        how: 'Demandez le droit correspondant (Envoyer des messages, Joindre des fichiers…) pour votre rôle dans ce salon.',
      };
    case 'bot_sans_droit':
      return {
        what: 'Le bot n’a pas le droit nécessaire dans ce salon.',
        why: 'Les droits effectifs du bot dans ce salon (rôle, catégorie, règles du salon) ne suffisent pas.',
        how: 'Accordez au rôle du bot « Voir le salon », « Envoyer des messages » et « Lire l’historique » dans ce salon.',
      };
    case 'salon_exclu':
      return {
        what: 'Ce salon est exclu du centre.',
        why: 'Un administrateur l’a retiré de la liste des salons accessibles.',
        how: 'Réglages du centre, liste des salons exclus.',
      };
    case 'jeton_bot_refuse':
      return explainDiscordRefusal(401, null);
    default:
      return null;
  }
}
