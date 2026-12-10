import type { Ed } from './types';

/**
 * Phase 12.4 — recherche complémentaire. Une seule page nouvelle a pu être LUE (un guide de joueur sur Steam) : les autres sites
 * trouvés par la recherche (guides en anglais, russe, japonais, français) sont bloqués par le réseau de l'application et n'ont donc PAS
 * été lus ; rien n'en est repris. Les fiches ci-dessous sont étiquetées « à confirmer » : une seule source, valeur liée à la version.
 */
export const RECHERCHE_12_4: Ed[] = [
  {
    slug: 'meca-limite-policiers-ville',
    kind: 'MECHANIC',
    category: 'regles',
    nameEn: 'Police officers cap per city (unconfirmed)',
    nameFr: 'Nombre maximal de policiers par ville (à confirmer)',
    summary:
      'Un guide de joueur indique une limite actuelle de 4 policiers par ville ; les policiers réapparaissent, ont une meilleure voiture et un meilleur équipement mais des récompenses plus faibles. Valeur liée à la version du jeu, non confirmée par l’éditeur.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: 'guide de joueur, novembre 2026 (valeur dite « actuelle »)',
    synonyms: ['limite policiers', 'nombre de policiers', 'police cap', 'max police'],
    tags: ['police', 'limite'],
    src: [
      [
        'steam-guide-debutant',
        'Section « Police » : limite actuelle de 4 policiers maximum par ville, formulée comme valeur de la version courante.',
      ],
    ],
    rel: ['meca-police-fonctionnement', 'guide-devenir-policier'],
    body: `- **Ce que dit la source** : « presque toujours plus de policiers que de criminels » ; les policiers réapparaissent et ont meilleure voiture et équipement, mais des récompenses plus faibles ; limite actuelle de **4 policiers par ville**.
- **Pourquoi à confirmer** : une seule source, aucune mention dans le centre d'aide officiel ni dans les annonces ; ces plafonds changent d'une mise à jour à l'autre.
- **Conséquence pratique** : ne comptez pas sur ce chiffre pour planifier un braquage ; observez la ville avant de masquer.`,
  },
  {
    slug: 'guide-points-a-confirmer',
    kind: 'GUIDE',
    category: 'guides',
    nameEn: 'Open questions and contradictions between sources',
    nameFr: 'Points à confirmer et contradictions entre sources',
    summary:
      'Liste honnête de ce que les sources ne tranchent pas (ou se contredisent) : valeurs liées à un correctif, affirmations d’une seule source, pages non lues. À relire avant de bâtir une stratégie dessus.',
    difficulty: 'INTERMEDIATE',
    reliability: 'TO_CONFIRM',
    gameVersion: 'recherche du 10/12/2026',
    synonyms: ['contradictions', 'incertitudes', 'à vérifier', 'non confirmé', 'unconfirmed', 'open questions'],
    tags: ['fiabilité', 'contradictions'],
    src: [
      ['steam-guide-debutant', 'Ouverture d’un cargo vs vente ; compteurs de billets ; limite de policiers.'],
      ['kefir-aide', 'Aucun gain par cible publié par l’éditeur.'],
    ],
    rel: ['meca-limite-policiers-ville', 'meca-argent-sale-propre', 'meca-livraisons-arbre'],
    body: `## Valeurs liées à un correctif
- **Ouvrir un cargo ou le vendre ?** Le guide de joueur lu affirme que, depuis son dernier correctif, ouvrir le cargo à l'établi rapporte plus que le vendre au Smuggler. Aucune source officielle ne le confirme : mesurez sur votre propre session avant d'en faire une règle.
- **Compteurs de billets** : le même guide dit qu'ils accélèrent le bureau de blanchiment (qui continue hors ligne). Le gain exact n'est pas publié.
- **Policiers par ville** : 4 maximum d'après une seule source (voir la fiche dédiée).

## Ce qui n'est publié par personne
- Les **gains par cible** : l'éditeur ne publie aucune table ; tout chiffre de « butin potentiel » est le maximum listé par une base de données, jamais une promesse.
- Les **taux de drop** des conteneurs.

## Sources non lues
Plusieurs guides trouvés par recherche (anglais, russe, japonais, français) n'ont pas pu être ouverts depuis l'application : leur contenu n'est PAS repris ici. Une affirmation qui n'apparaît que dans un titre de résultat de recherche reste une piste, pas un fait.

## Avertissement sur le guide de joueur
Steam y affiche un message de retrait de la communauté et d'incompatibilité avec le jeu, et des commentaires évoquent des bannissements : ses conseils d'exploitation éventuels ne sont pas repris.`,
  },
];
