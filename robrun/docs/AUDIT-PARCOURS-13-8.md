# Audit des parcours — phase 13.8

Méthode et limites (à lire d'abord) :

- Les nombres de clics ci-dessous sont **décomptés en suivant chaque parcours dans l'interface** (menu latéral sur ordinateur, barre du bas + feuille « Menu » sur téléphone), pas mesurés par un outil de télémétrie. « Avant » = état au début de la phase 13.8 ; « Après » = état actuel de la branche.
- Un clic de **dépliage d'une catégorie du menu** est compté quand la catégorie visée est repliée. La catégorie de la page courante est toujours ouverte ; l'état des autres est mémorisé par navigateur (`robrun.nav.groups.v1`).
- La recherche rapide (Ctrl/⌘ K) ouvre n'importe quelle page autorisée en 3 frappes ; elle n'est pas comptée comme un clic.
- Chaque parcours suppose le **droit nécessaire** : sans lui, le lien n'existe pas dans le menu (aucun lien inutilisable).

## Décompte (ordinateur / téléphone)

| Parcours                          | Avant (PC / tél.) | Après (PC / tél.) | Remarque                                                                                                                                                     |
| --------------------------------- | ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Consulter son profil              | 1 / 2             | 1 / 2             | Pied du menu (« Profil ») ; sur téléphone : « Menu » puis « Profil ».                                                                                        |
| Déclarer une contribution         | 3 / 4             | 3 / 4             | Annuaire → fiche du membre → saisie. Inchangé : les droits financiers exigent la fiche. Piste : raccourci depuis l'accueil (non fait).                       |
| Trouver un objet                  | 2 / 3             | 2 / 3             | Encyclopédie → recherche (ou Ctrl/⌘ K : 3 frappes + Entrée). Illustrations des 495 objets déjà présentes.                                                  |
| Envoyer un message Discord        | 3 / 4             | 2 / 3             | Avant : Administration → Control Center → salon → écrire. Après : l'accueil des responsables propose « Écrire sur Discord » ; l'envoi est direct (sans aperçu obligatoire). |
| Configurer une automatisation     | 3 / 4             | 2 / 3             | « Messages automatiques » dans les priorités de l'accueil ; filtres mémorisés (catégorie/état) : on retrouve sa vue.                                         |
| Créer un salon                    | 3 / 4             | 3 / 4             | Serveur → zone « Salons » → créer. Inchangé (outil à liste + détail déjà en onglets défilants).                                                              |
| Consulter les finances autorisées | 2 / 3             | 1–2 / 3           | Carte « Finances » de l'accueil (si droit) ; sinon Clan et finances → Finances (catégorie repliée : +1 clic la première fois).                              |
| Planifier une opération           | 3 / 4             | 2 / 3             | Priorités de l'accueil : « Planifier une opération » → formulaire. La fermeture d'une saisie modifiée demande maintenant confirmation.                        |

## Cinq profils

| Profil          | Accueil                                                                                          | Menu visible                                          | Vérifié                                                        |
| --------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | -------------------------------------------------------------- |
| Propriétaire    | Bandeau « Priorités » (santé en une ligne + 4 actions), alertes, état du clan, outils responsables | Tout (catalogue 80), Administration avant les pages joueur sur `/admin/*` | Captures PC + iPhone SE (`home-proprio-*`)                     |
| Administrateur  | Idem, limité aux pages que ses droits ouvrent (`staffActions` filtré par `visibleRoutes`)         | Selon droits                                          | Test `phase138-home-profile` (liens jamais hors droits)         |
| Officier        | Bandeau « Pour le clan » (opérations, membres, finances/classement selon droits) pour qui organise des opérations sans accès à l'administration ; finances seulement avec `contributions.view` | Selon droits | Capture `home2-capitaine-pc` ; test `phase138-home-profile` |
| Membre          | Accueil joueur inchangé (annonces, opérations, progression, outils) ; aucun bloc de responsable  | Pages joueur                                          | Captures `home-membre-*`                                       |
| Recrue          | Idem membre, finances en lecture seule (règle Recrue inchangée)                                  | Pages joueur                                          | Captures `home-recrue-*`                                       |

## Limites honnêtes

- Pas de mesure instrumentée (pas de télémétrie ajoutée : choix de confidentialité).
- Le parcours « déclarer une contribution » n'a pas été raccourci ; une entrée directe depuis l'accueil reste une piste.
- L'état « suspendue » d'une automatisation (arrêt automatique après 5 échecs) n'est pas encore un filtre du catalogue : la donnée vit côté SMART et n'est pas exposée par l'instantané actuel.
- Rien n'a été validé sur un vrai Discord ; les parcours Discord ont été essayés avec le faux Discord de démonstration.
