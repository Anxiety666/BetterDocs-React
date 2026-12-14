import type { TrackDef } from './types';

export const TRACKS: TrackDef[] = [
  {
    id: 'recrue',
    level: 'DEBUTANT',
    title: 'Recrue',
    promise: 'Les fondamentaux : rôles, pertes, premier argent, argent propre.',
    audience: 'Vous découvrez ROB RUN ou vous reprenez après un Wipe.',
    guide: {
      objective: 'Savoir choisir son rôle, limiter ses pertes et gagner son premier argent sans prendre de risque inutile.',
      learn: [
        'Les rôles et la ville : civil, criminel, policier ; durée d’une visite',
        'Mort, reddition et pertes : ce que l’on perd selon la fin de l’aventure',
        'Premier argent : les revenus sans outil ni clé',
        'Argent sale, argent propre : pourquoi blanchir',
      ],
      order:
        'On commence par ce qui peut vous coûter cher (rôle, mort), puis on construit le premier revenu, et seulement ensuite on parle d’argent sale.',
      example: 'Une visite à Looty Bay dure 40 minutes au plus, et quitter la ville efface le statut de criminel.',
      exercise:
        'À votre prochaine visite, choisissez un rôle avant d’inviter votre groupe, explorez sans le masque, puis cochez la liste de contrôle de chaque module.',
      next: 'combattant',
    },
  },
  {
    id: 'combattant',
    level: 'INTERMEDIAIRE',
    title: 'Combattant',
    promise: 'Braquer proprement, se battre à armes égales et sortir vivant.',
    audience: 'Vous maîtrisez les bases et voulez des braquages plus sûrs.',
    guide: {
      objective: 'Braquer un petit commerce proprement, comprendre un combat et sortir vivant avec le butin.',
      learn: [
        'Alarmes et caméras : les durées qui comptent',
        'Braquer un petit commerce : la méthode en trois gestes',
        'Armes, armure et combat : ce qui décide d’un combat',
        'Fuir et survivre : préparer la sortie',
      ],
      order:
        'On apprend d’abord à éviter les risques (alarmes), puis à braquer, puis à se battre, et on termine par la fuite : le butin n’est gardé que si l’on sort en vie.',
      example: 'Le butin n’est gardé que si l’on sort en vie : préparer la fuite compte autant que le braquage.',
      exercise:
        'Repérez la sortie avant de braquer, appliquez la méthode en trois gestes sur un petit commerce, puis vérifiez la liste de contrôle du module « Fuir et survivre ».',
      next: 'veteran',
    },
  },
  {
    id: 'veteran',
    level: 'INTERMEDIAIRE',
    title: 'Vétéran',
    promise: 'Cargaison, clés, base et cycle de sept jours.',
    audience: 'Vous avez un terrain et voulez un revenu régulier.',
    guide: {
      objective: 'Obtenir un revenu régulier : cargaison, clés, première base et préparation du Wipe.',
      learn: [
        'Cargaison et contrebande : ramasser, vendre ou ouvrir',
        'Clés, outils et troc : une clé n’ouvre qu’un lieu',
        'Votre première base : louer, choisir son niveau, protéger',
        'Le cycle de sept jours et le Wipe : ce qui est effacé ou conservé',
      ],
      order: 'La cargaison finance les clés et la base ; le cycle de sept jours donne le calendrier de tout le reste.',
      example: 'Chaque clé n’ouvre qu’un seul lieu.',
      exercise: 'Avant le prochain Wipe, notez ce qui est effacé et ce qui est conservé, puis comparez avec votre inventaire.',
      next: 'expert',
    },
  },
  {
    id: 'expert',
    level: 'EXPERT',
    title: 'Expert',
    promise: 'Production, grands braquages et défense de base.',
    audience: 'Vous cherchez les chaînes les plus rentables et les plus risquées.',
    guide: {
      objective: 'Choisir et enchaîner les chaînes les plus rentables, en connaissant leur risque et défendre sa base.',
      learn: [
        'Production : culture et cristaux, coût de démarrage',
        'Les grands braquages : quatre cibles fixes, chacune avec un outil obtenu par troc',
        'Défense de base et décodeurs : fusibles, pièce forte, stockage réparti',
      ],
      order:
        'On produit d’abord (revenu), on s’attaque ensuite aux grands braquages (gros gains, gros risque), et on termine par la défense de ce qu’on a gagné.',
      example: 'Il n’y a pas de protection hors ligne : fusibles, pièce forte et stockage réparti sont vos seules défenses.',
      exercise: 'Répartissez votre stockage sur plusieurs endroits et vérifiez vos fusibles avant de vous déconnecter.',
      next: 'commandement',
    },
  },
  {
    id: 'commandement',
    level: 'EXPERT',
    title: 'Commandement',
    promise: 'Clans, districts, départ collectif et gestion du cycle.',
    audience: 'Vous organisez d’autres joueurs.',
    guide: {
      objective: 'Organiser un clan : districts, départ collectif et gestion du cycle, sans toucher aux finances du jeu.',
      learn: [
        'Clans et districts : tailles, conditions de fondation, pyramide des taxes',
        'Organiser un départ collectif : planifier le changement de serveur',
        'Gérer le cycle du clan : répartir les semaines, anticiper la liquidation',
      ],
      order: 'La structure du clan d’abord, puis le départ collectif (le grand événement du cycle), puis la gestion régulière.',
      example: 'Planifier un départ collectif ne lance aucun Wipe et ne touche ni aux finances ni aux rôles.',
      exercise:
        'Préparez le calendrier de la semaine à venir pour votre clan, puis planifiez un départ dans le site ou avec la commande /wipe.',
      next: null,
    },
  },
];
