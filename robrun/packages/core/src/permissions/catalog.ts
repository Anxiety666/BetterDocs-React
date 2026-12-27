/**
 * Catalogue central des permissions du site.
 *
 * Convention de nommage : `<ressource>.<action>` en minuscules ; actions normalisées :
 *   view (consultation) · create (création) · update (modification) · delete (suppression)
 *   · manage / access (administration).
 *
 * AJOUTER UNE PERMISSION = ajouter une entrée ci-dessous. Rien d'autre à modifier : le RBAC, l'API
 * d'administration et l'interface (matrice de permissions) se basent sur ce catalogue. Les droits accordés
 * sont stockés sous forme de chaînes ; une clé inconnue du catalogue est ignorée (donc refusée).
 */

export const PERMISSION_KINDS = ['view', 'create', 'update', 'delete', 'admin'] as const;
export type PermissionKind = (typeof PERMISSION_KINDS)[number];

export const KIND_LABELS: Record<PermissionKind, string> = {
  view: 'Consultation',
  create: 'Création',
  update: 'Modification',
  delete: 'Suppression',
  admin: 'Administration',
};

export interface PermissionDefinition {
  readonly key: string;
  readonly kind: PermissionKind;
  readonly label: string;
  readonly description: string;
  /**
   * Une permission sensible impose une vérification de rôles très récente (ou en direct auprès de Discord)
   * et n'est jamais tolérée sur des données périmées si Discord est injoignable.
   */
  readonly sensitive: boolean;
}

export const PERMISSION_DEFINITIONS = [
  {
    key: 'dashboard.view',
    kind: 'view',
    label: 'Voir le tableau de bord',
    description: "Accès au tableau de bord de l'espace privé.",
    sensitive: false,
  },
  { key: 'profile.view', kind: 'view', label: 'Voir son profil', description: 'Accès à sa propre page de profil.', sensitive: false },
  {
    key: 'admin.access',
    kind: 'admin',
    label: "Accéder à l'administration",
    description: "Accès à l'espace d'administration (nécessaire en plus de la permission propre à chaque page d'administration).",
    sensitive: true,
  },
  {
    key: 'permissions.manage',
    kind: 'admin',
    label: 'Gérer les permissions',
    description: 'Associer des permissions du site aux rôles Discord et consulter les permissions effectives des membres.',
    sensitive: true,
  },
  {
    key: 'audit.view',
    kind: 'view',
    label: "Consulter le journal d'audit",
    description: "Consulter l'historique des modifications de permissions et des actions administratives.",
    sensitive: true,
  },
  {
    key: 'members.view',
    kind: 'view',
    label: 'Voir la liste des membres',
    description: 'Consulter la liste des membres du serveur (avatar, pseudos, rôles, statut sur le serveur).',
    sensitive: false,
  },
  {
    key: 'members.details.view',
    kind: 'view',
    label: 'Voir le détail des membres',
    description:
      'Voir les données personnelles détaillées : identifiant Discord, dates de connexion au site, date d’arrivée, permissions effectives.',
    sensitive: true,
  },
  {
    key: 'profile.update',
    kind: 'update',
    label: 'Modifier son profil',
    description: 'Renseigner son pseudo ROB RUN (déclaratif) et sa courte présentation.',
    sensitive: true,
  },
  {
    key: 'announcements.view',
    kind: 'view',
    label: 'Voir les annonces',
    description: 'Lire les annonces internes qui visent ses rôles (ou tout le monde).',
    sensitive: false,
  },
  {
    key: 'announcements.create',
    kind: 'create',
    label: 'Créer des annonces',
    description: 'Rédiger et publier des annonces internes, ciblées ou non par rôle.',
    sensitive: true,
  },
  {
    key: 'announcements.update',
    kind: 'update',
    label: 'Modifier des annonces',
    description: 'Modifier les annonces existantes (texte, importance, épinglage, dates, rôles visés) et voir celles de tous les rôles.',
    sensitive: true,
  },
  {
    key: 'announcements.archive',
    kind: 'update',
    label: 'Archiver des annonces',
    description: 'Archiver ou restaurer des annonces (elles ne sont jamais supprimées).',
    sensitive: true,
  },
  {
    key: 'settings.view',
    kind: 'view',
    label: 'Voir la configuration du site',
    description: "Consulter les réglages d'affichage du site (nom, logo, couleur, messages).",
    sensitive: true,
  },
  {
    key: 'settings.manage',
    kind: 'admin',
    label: 'Gérer la configuration du site',
    description: "Modifier le nom, le logo, la couleur principale, le message d'accueil et la description du serveur.",
    sensitive: true,
  },
  {
    key: 'bot.status.view',
    kind: 'view',
    label: "Voir l'état du bot",
    description: "Consulter l'état du bot et de la synchronisation Discord (signal de vie, dernière synchronisation, dernière erreur).",
    sensitive: true,
  },
  {
    key: 'contributions.view',
    kind: 'view',
    label: 'Voir les finances des joueurs (totaux)',
    description:
      'Voir, pour chaque membre, l’argent rapporté et l’argent dépensé (argent virtuel du jeu), le bénéfice net, le ratio de rentabilité, les nombres de transactions, ainsi que le tableau de bord financier du clan. Lecture seule, y compris pour son propre compte.',
    sensitive: true,
  },
  {
    key: 'contributions.history.view',
    kind: 'view',
    label: "Voir l'historique financier",
    description:
      "Voir l'historique détaillé de chaque membre : type (rapporté ou dépensé), montant, date de la transaction et d'enregistrement, motif, responsable, annulations et corrections. Lecture seule.",
    sensitive: true,
  },
  {
    key: 'contributions.leaderboard.view',
    kind: 'view',
    label: 'Voir les classements financiers',
    description:
      'Voir le classement de rentabilité (ou par bénéfice net, argent rapporté, argent dépensé, nombre de contributions) sur toute période, et les meilleurs contributeurs du tableau de bord.',
    sensitive: true,
  },
  {
    key: 'contributions.create',
    kind: 'create',
    label: 'Enregistrer de l’argent rapporté ou dépensé',
    description:
      "Enregistrer de l'argent rapporté par un membre ou de l'argent dépensé pour un membre, pour un joueur moins élevé que soi dans la hiérarchie (jamais pour soi-même, sauf l'administrateur principal).",
    sensitive: true,
  },
  {
    key: 'contributions.correct',
    kind: 'update',
    label: 'Corriger ou annuler des transactions financières',
    description:
      "Corriger ou annuler une transaction (rapportée ou dépensée) avec un motif (jamais supprimée : l'original est conservé, jamais comptée deux fois). Exige de pouvoir consulter l'historique ; impossible sur ses propres transactions et sur celles d'un membre de rang égal ou supérieur.",
    sensitive: true,
  },
  {
    key: 'treasury.view',
    kind: 'view',
    label: 'Voir la banque du clan (solde et statistiques)',
    description:
      'Voir la page Banque : solde calculé, solde initial déclaré, total des recettes et des dépenses, évolution du solde et répartition des dépenses par catégorie (totaux uniquement, sans le détail des opérations). Lecture seule. Le solde est un calcul du site à partir des opérations saisies, jamais la lecture du jeu.',
    sensitive: true,
  },
  {
    key: 'treasury.history.view',
    kind: 'view',
    label: "Voir l'historique de la banque",
    description:
      "Voir l'historique chronologique de la caisse (opérations collectives avec leur auteur, leur catégorie et leur motif, et mouvements issus des finances individuelles) et le rechercher. Les noms de joueurs et les commentaires des finances individuelles ne sont affichés qu'avec les droits financiers correspondants. Lecture seule.",
    sensitive: true,
  },
  {
    key: 'treasury.create',
    kind: 'create',
    label: 'Enregistrer des recettes et dépenses collectives',
    description:
      'Enregistrer une recette ou une dépense collective de la caisse (indépendante des finances individuelles des joueurs), sur le site ou avec les commandes Discord /recette et /decaissement. Chaque opération est attribuée à son auteur et journalisée.',
    sensitive: true,
  },
  {
    key: 'treasury.correct',
    kind: 'update',
    label: 'Corriger ou annuler des opérations de la banque',
    description:
      "Corriger ou annuler une opération collective avec un motif (jamais supprimée : l'original est conservé, jamais comptée deux fois). Exige de pouvoir consulter l'historique de la banque. Les régularisations ne sont pas modifiables.",
    sensitive: true,
  },
  {
    key: 'treasury.reconcile',
    kind: 'admin',
    label: 'Initialiser et rapprocher la caisse',
    description:
      "Autorité sur la caisse : initialiser la caisse avec le montant réellement disponible en jeu, comparer le solde calculé au montant réel, enregistrer une régularisation (motif obligatoire) et gérer les catégories d'opérations. Réservé au fondateur par défaut.",
    sensitive: true,
  },
  {
    key: 'privacy.manage',
    kind: 'admin',
    label: 'Gérer la confidentialité et le RGPD',
    description:
      'Traiter les demandes RGPD (accès, rectification, effacement…), valider un effacement, simuler les effacements, consulter les statistiques de conservation et configurer les purges. Jamais accordée automatiquement.',
    sensitive: true,
  },
  {
    key: 'events.view',
    kind: 'view',
    label: 'Voir les opérations du clan',
    description: 'Consulter le calendrier des opérations qui visent ses rôles (ou tout le monde) et la liste de leurs participants.',
    sensitive: false,
  },
  {
    key: 'events.respond',
    kind: 'update',
    label: 'Répondre aux opérations',
    description: 'Indiquer sa présence (présent, absent, incertain) et la modifier jusqu’au début de l’opération.',
    sensitive: true,
  },
  {
    key: 'events.create',
    kind: 'create',
    label: 'Créer des opérations',
    description: 'Créer des opérations (date, heure, objectif, places, rôles autorisés) et choisir leur publication sur Discord.',
    sensitive: true,
  },
  {
    key: 'events.update',
    kind: 'update',
    label: 'Gérer les opérations',
    description:
      'Modifier ou annuler une opération (date, heure, places), voir toutes les opérations quel que soit leur ciblage et marquer les présences réelles. Informe automatiquement les participants.',
    sensitive: true,
  },
  {
    key: 'events.manage',
    kind: 'admin',
    label: 'Configurer les opérations',
    description: 'Choisir le salon Discord de publication des opérations et les rappels proposés par défaut.',
    sensitive: true,
  },
  {
    key: 'sessions.view',
    kind: 'view',
    label: 'Consulter les sessions de jeu et leurs archives',
    description:
      'Voir la liste des sessions de jeu (serveurs successifs du clan), leurs statistiques financières figées, les archives en lecture seule et la comparaison entre sessions. Ne permet aucun Wipe : celui-ci est réservé aux administrateurs principaux.',
    sensitive: true,
  },
  {
    key: 'corrections.view',
    kind: 'view',
    label: 'Consulter l’historique des corrections financières',
    description:
      'Voir, pour la session de jeu, les ajouts, retraits, corrections, annulations et reprises d’écritures (montants avant/après, motif, auteur) et les écritures corrigeables. Lecture seule.',
    sensitive: true,
  },
  {
    key: 'corrections.apply',
    kind: 'update',
    label: 'Appliquer des corrections financières',
    description:
      'Ajouter ou retirer un montant, corriger, annuler ou refaire une écriture, avec aperçu, motif obligatoire et confirmation. S’ajoute aux droits d’écriture habituels (contributions ou banque) et à la hiérarchie : ne remplace aucun d’eux.',
    sensitive: true,
  },
  {
    key: 'automation.view',
    kind: 'view',
    label: 'Consulter le centre d’automatisation',
    description:
      'Voir les automatisations (état, salon, horaires, seuils), leurs dernières et prochaines exécutions, l’historique, les erreurs et les incidents techniques. Lecture seule.',
    sensitive: true,
  },
  {
    key: 'automation.manage',
    kind: 'update',
    label: 'Configurer les automatisations',
    description:
      'Activer ou désactiver une automatisation, choisir son salon, ses rôles, ses horaires et ses seuils, prévisualiser, envoyer un test et relancer un envoi en échec. Les messages peuvent contenir des données financières ou de membres : le salon est vérifié à chaque envoi.',
    sensitive: true,
  },
  {
    key: 'automation.advanced',
    kind: 'update',
    label: 'Réglages avancés des automatisations',
    description:
      'Personnaliser le titre, le texte, la couleur, les rôles mentionnés, les jours et plages horaires, le mode de diffusion (complet ou anonymisé), et restaurer les valeurs par défaut. Les dérogations de diffusion restent réservées aux administrateurs principaux.',
    sensitive: true,
  },
  {
    key: 'wiki.view',
    kind: 'view',
    label: 'Consulter l’encyclopédie ROB RUN',
    description:
      'Lire l’encyclopédie : objets, clés, armes, braquages, guides et astuces, avec sources, date de vérification et niveau de fiabilité. Connaissances du jeu uniquement, aucune donnée de membre ni du clan.',
    sensitive: false,
  },
  {
    key: 'wiki.edit',
    kind: 'update',
    label: 'Rédiger dans l’encyclopédie',
    description:
      'Créer et modifier des brouillons de fiches, guides et astuces, corriger une fiche, ajouter des sources et signaler une donnée obsolète. Ne permet pas de publier : la publication exige « Administrer l’encyclopédie ».',
    sensitive: true,
  },
  {
    key: 'wiki.manage',
    kind: 'admin',
    label: 'Administrer l’encyclopédie',
    description:
      'Publier, archiver et restaurer des fiches, gérer catégories et sources, lancer l’import des données MetaForge, consulter l’historique des modifications et traiter les signalements. Le contenu publié est visible de tous les lecteurs.',
    sensitive: true,
  },
  {
    key: 'departures.plan',
    kind: 'update',
    label: 'Planifier le départ collectif (Wipe du clan)',
    description:
      'Programmer, modifier (date, heure, serveur, région, message, rôle à prévenir) et annuler le prochain départ collectif du clan, choisir le salon d’annonce et les délais de rappel. Planification seulement : cela ne lance aucun Wipe et ne touche ni aux finances ni aux sessions. Consulter le départ et répondre Présent, Absent ou Incertain relèvent des droits des opérations (« Voir les opérations », « Répondre aux opérations »).',
    sensitive: true,
  },
  {
    key: 'reminders.manage',
    kind: 'update',
    label: 'Gérer les rappels privés aux membres',
    description:
      'Voir les membres qui n’ont jamais utilisé le site, leur envoyer un rappel privé individuel (sélection, aperçu, confirmation du nombre de destinataires), personnaliser le message, activer l’envoi automatique et consulter l’historique. La liste étant nominative, la permission « Voir la liste des membres » est exigée en plus. Chaque envoi revérifie ces droits ; aucun membre ayant refusé les rappels n’est relancé.',
    sensitive: true,
  },
  {
    key: 'automation.goals',
    kind: 'update',
    label: 'Gérer les objectifs de contribution',
    description:
      'Créer, modifier ou désactiver les objectifs de contribution par rôle et l’objectif collectif du clan. Les objectifs servent aux rapports et rappels automatiques ; ils ne modifient aucun montant.',
    sensitive: true,
  },
  {
    key: 'intel.view',
    kind: 'view',
    label: 'Consulter les renseignements du jeu',
    description:
      'Voir la page Renseignements : joueurs en ligne, serveurs, Wipe estimé, actualités et fiches du jeu. Données publiques de MetaForge et Steam, sources et date d’actualisation affichées.',
    sensitive: false,
  },
  {
    key: 'intel.manage',
    kind: 'update',
    label: 'Choisir le serveur du clan',
    description:
      'Choisir le serveur de jeu actuel du clan dans la liste et l’associer à la session active, et voir les alertes de fermeture de serveur. Ne déclenche jamais de Wipe ni de remise à zéro financière.',
    sensitive: true,
  },
  {
    key: 'discord.channels.view',
    kind: 'view',
    label: 'Voir les salons Discord (DISCORD CONTROL CENTER)',
    description:
      'Parcourir les catégories, salons et fils du serveur Discord configuré et leurs détails. Aucun message privé n\u2019est jamais accessible.',
    sensitive: true,
  },
  {
    key: 'discord.messages.read',
    kind: 'view',
    label: 'Lire les messages des salons Discord',
    description:
      'Consulter à la demande l\u2019historique des salons que le bot et vous pouvez voir sur Discord. Rien n\u2019est copié durablement.',
    sensitive: true,
  },
  {
    key: 'discord.messages.send',
    kind: 'create',
    label: 'Écrire au nom d\u2019El Zobbot',
    description:
      'Envoyer un message, une réponse ou un embed dans un salon, sous l\u2019identité du bot. Chaque envoi est attribué à son auteur dans le journal.',
    sensitive: true,
  },
  {
    key: 'discord.messages.edit_own',
    kind: 'update',
    label: 'Modifier les messages d\u2019El Zobbot',
    description: 'Modifier un message publié par le bot (jamais celui d\u2019un membre).',
    sensitive: true,
  },
  {
    key: 'discord.messages.delete_own',
    kind: 'delete',
    label: 'Supprimer les messages d\u2019El Zobbot',
    description: 'Supprimer un message publié par le bot (jamais celui d\u2019un membre).',
    sensitive: true,
  },
  {
    key: 'discord.attachments.send',
    kind: 'create',
    label: 'Envoyer des pièces jointes via El Zobbot',
    description: 'Joindre des images et fichiers autorisés (liste fermée, contrôle du contenu) à un message du bot.',
    sensitive: true,
  },
  {
    key: 'discord.audit.view',
    kind: 'view',
    label: 'Consulter le journal du DISCORD CONTROL CENTER',
    description:
      'Voir qui a envoyé, modifié ou supprimé quel message, dans quel salon et avec quel résultat (sans le contenu des conversations).',
    sensitive: true,
  },
  {
    key: 'discord.settings.manage',
    kind: 'admin',
    label: 'Régler le DISCORD CONTROL CENTER',
    description: 'Activer ou désactiver la lecture et l\u2019écriture, exclure des salons, régler les limites. Désactivé par défaut.',
    sensitive: true,
  },
  // --- Phase 13.7.4 : messagerie avancée, atelier de communication et modération. Toutes sensibles, jamais accordées automatiquement.
  {
    key: 'discord.messages.react',
    kind: 'create',
    label: 'Réagir à un message au nom d\u2019El Zobbot',
    description: 'Ajouter ou retirer UNE réaction du bot sur un message (jamais la réaction d\u2019un membre).',
    sensitive: true,
  },
  {
    key: 'discord.messages.pin',
    kind: 'update',
    label: 'Épingler des messages via El Zobbot',
    description:
      'Épingler ou désépingler un message d\u2019un salon (nécessite le droit « Épingler des messages » du bot et le vôtre sur Discord).',
    sensitive: true,
  },
  {
    key: 'discord.polls.create',
    kind: 'create',
    label: 'Créer des sondages Discord',
    description: 'Publier un sondage Discord natif (question, 2 à 10 réponses, durée) sous l\u2019identité du bot.',
    sensitive: true,
  },
  {
    key: 'discord.schedule.manage',
    kind: 'admin',
    label: 'Programmer et annuler des annonces',
    description:
      'Programmer une annonce ou un sondage à une date précise (file de SMART AUTOMATION), la consulter et l\u2019annuler avant sa publication.',
    sensitive: true,
  },
  {
    key: 'discord.moderation.view',
    kind: 'view',
    label: 'Consulter le centre de modération',
    description:
      'Voir les signalements internes, l\u2019historique des sanctions et le journal de modération accessible au bot. Aucune action possible avec ce seul droit.',
    sensitive: true,
  },
  {
    key: 'discord.moderation.warn',
    kind: 'create',
    label: 'Enregistrer un avertissement interne',
    description:
      'Inscrire un avertissement dans l\u2019historique interne d\u2019un membre (aucune action sur Discord), avec motif et confirmation.',
    sensitive: true,
  },
  {
    key: 'discord.moderation.delete_message',
    kind: 'delete',
    label: 'Supprimer le message d\u2019un membre (modération)',
    description:
      'Supprimer un message précis d\u2019un membre pour motif de modération (jamais en masse). Nécessite aussi « Gérer les messages » sur Discord pour vous et pour le bot.',
    sensitive: true,
  },
  {
    key: 'discord.moderation.timeout',
    kind: 'update',
    label: 'Exclure temporairement un membre (timeout)',
    description:
      'Réduire un membre au silence pour 28 jours au plus, ou lever cette exclusion. Hiérarchie des rôles respectée ; nécessite « Exclure temporairement des membres » sur Discord.',
    sensitive: true,
  },
  {
    key: 'discord.moderation.kick',
    kind: 'delete',
    label: 'Expulser un membre du serveur',
    description:
      'Expulser un membre (il peut revenir). Confirmation renforcée, hiérarchie des rôles respectée, droit « Expulser des membres » requis sur Discord.',
    sensitive: true,
  },
  {
    key: 'discord.moderation.ban',
    kind: 'delete',
    label: 'Bannir ou débannir un membre',
    description:
      'Bannir un membre du serveur ou lever un bannissement. Confirmation renforcée, hiérarchie des rôles respectée, droit « Bannir des membres » requis sur Discord.',
    sensitive: true,
  },
  {
    key: 'discord.moderation.manage',
    kind: 'admin',
    label: 'Gérer les motifs et signalements de modération',
    description: 'Ajouter ou désactiver des motifs de modération et traiter (classer) les signalements internes.',
    sensitive: true,
  },
  {
    key: 'discord.roles.view',
    kind: 'view',
    label: 'Consulter les rôles du serveur (SERVER MANAGER)',
    description:
      'Voir les rôles Discord, leurs droits effectifs, comparer deux rôles et prévisualiser une modification. Aucune écriture possible avec ce seul droit.',
    sensitive: true,
  },
  {
    key: 'discord.roles.manage',
    kind: 'admin',
    label: 'Créer, modifier, dupliquer et supprimer des rôles Discord',
    description:
      'Gérer les rôles du serveur (nom, couleur, icône, position, droits) avec aperçu, hiérarchie stricte, anti-élévation et confirmation. Jamais le droit Administrateur. Exige « Gérer les rôles » sur Discord pour vous et pour le bot.',
    sensitive: true,
  },
  {
    key: 'discord.roles.assign',
    kind: 'update',
    label: 'Attribuer ou retirer des rôles à des membres',
    description:
      'Ajouter ou retirer un rôle à un membre, dans la hiérarchie Discord, hors rôles protégés et critiques. Exige « Gérer les rôles » sur Discord pour vous et pour le bot.',
    sensitive: true,
  },
  {
    key: 'discord.channels.manage',
    kind: 'admin',
    label: 'Gérer les catégories et salons Discord',
    description:
      'Créer, modifier, dupliquer, réordonner et supprimer catégories et salons (texte, vocal, forum), droits de salon, mode lent, sujets. Suppression avec aperçu et confirmation. Exige « Gérer les salons » sur Discord pour vous et pour le bot.',
    sensitive: true,
  },
  {
    key: 'discord.welcome.manage',
    kind: 'admin',
    label: 'Gérer l’accueil et l’intégration des recrues',
    description:
      'Configurer messages de bienvenue et de départ, règlement, parcours d’intégration et menus de rôles autorisés ; suivre la progression des recrues.',
    sensitive: true,
  },
  {
    key: 'discord.tickets.view',
    kind: 'view',
    label: 'Consulter les tickets',
    description:
      'Voir les tickets qui vous sont assignés ou de vos catégories ; la confidentialité reste stricte (jamais les tickets des autres catégories).',
    sensitive: true,
  },
  {
    key: 'discord.tickets.handle',
    kind: 'update',
    label: 'Traiter des tickets',
    description: 'Prendre en charge, répondre, changer le statut ou la priorité, fermer et rouvrir les tickets de vos catégories.',
    sensitive: true,
  },
  {
    key: 'discord.tickets.manage',
    kind: 'admin',
    label: 'Configurer le centre de tickets',
    description:
      'Créer et modifier les catégories de tickets, leurs formulaires, rôles gestionnaires, délais et salons ; réattribuer n’importe quel ticket.',
    sensitive: true,
  },
  {
    key: 'discord.recruitment.view',
    kind: 'view',
    label: 'Consulter les candidatures',
    description: 'Voir les candidatures et leur suivi (sans les notes internes).',
    sensitive: true,
  },
  {
    key: 'discord.recruitment.review',
    kind: 'update',
    label: 'Évaluer les candidatures',
    description: 'Lire et écrire les notes internes réservées, accepter, refuser ou mettre en attente une candidature.',
    sensitive: true,
  },
  {
    key: 'discord.recruitment.manage',
    kind: 'admin',
    label: 'Configurer le recrutement',
    description: 'Modifier les formulaires de candidature, les notifications et le lien avec les rôles Discord et les profils.',
    sensitive: true,
  },
  {
    key: 'discord.voice.manage',
    kind: 'admin',
    label: 'Configurer les salons vocaux temporaires',
    description: 'Définir les salons déclencheurs, noms, capacités et règles de suppression des salons vocaux temporaires.',
    sensitive: true,
  },
  {
    key: 'discord.stats.view',
    kind: 'view',
    label: 'Voir les statistiques communautaires',
    description:
      'Tableau de bord agrégé (croissance, activité par salon, vocal, tickets, candidatures). Aucun contenu de conversation n’est jamais conservé.',
    sensitive: true,
  },
  {
    key: 'discord.backup.view',
    kind: 'view',
    label: 'Consulter les sauvegardes de structure Discord',
    description: 'Voir l’historique des sauvegardes de configuration, les comparer et simuler une restauration (sans écriture).',
    sensitive: true,
  },
  {
    key: 'discord.backup.create',
    kind: 'create',
    label: 'Créer et exporter une sauvegarde de structure',
    description:
      'Enregistrer un instantané de la structure du serveur (rôles, salons, droits) et l’exporter ; importer un fichier vérifié.',
    sensitive: true,
  },
  {
    key: 'discord.backup.restore',
    kind: 'admin',
    label: 'Restaurer une configuration Discord',
    description:
      'Appliquer sélectivement une sauvegarde après simulation, avec confirmation renforcée. Ne supprime jamais rien et ne restaure jamais le droit Administrateur.',
    sensitive: true,
  },
] as const satisfies readonly PermissionDefinition[];

export type PermissionKey = (typeof PERMISSION_DEFINITIONS)[number]['key'];

export const PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_DEFINITIONS.map((p) => p.key);

const BY_KEY: ReadonlyMap<string, PermissionDefinition> = new Map(PERMISSION_DEFINITIONS.map((p) => [p.key, p]));

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === 'string' && BY_KEY.has(value);
}

export function getPermissionDefinition(key: string): PermissionDefinition | undefined {
  return BY_KEY.get(key);
}

export function isSensitive(key: PermissionKey): boolean {
  return BY_KEY.get(key)?.sensitive ?? true; // par prudence, l'inconnu est traité comme sensible
}

/** Permissions regroupées par type d'action, dans l'ordre d'affichage. */
export function groupPermissionsByKind(): { kind: PermissionKind; label: string; permissions: PermissionDefinition[] }[] {
  return PERMISSION_KINDS.map((kind) => ({
    kind,
    label: KIND_LABELS[kind],
    permissions: PERMISSION_DEFINITIONS.filter((p) => p.kind === kind),
  })).filter((g) => g.permissions.length > 0);
}
