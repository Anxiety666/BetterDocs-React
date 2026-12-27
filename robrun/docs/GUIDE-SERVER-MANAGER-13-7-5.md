# Guide d'utilisation — DISCORD SERVER MANAGER (phase 13.7.5)

Page : **`/admin/serveur`** (lien croisé avec DISCORD CONTROL CENTER, `/admin/discord`). Les noms « EL ZOBIUM » et « El Zobbot » sont provisoires.

## 1. Avant de commencer

1. **Les modifications sur Discord sont fermées par défaut.** Tant que l'interrupteur n'est pas ouvert, toute écriture est refusée (code `ecritures_desactivees`) ; les onglets restent consultables.
2. Pour l'ouvrir : onglet **Réglages** → case « Autoriser les modifications sur Discord » → Enregistrer. Seul un administrateur principal peut le faire. La pastille en haut de page passe à « Modifications sur Discord autorisées ».
3. Chaque action est **revérifiée en direct** avec vos droits Discord **et** ceux du bot. Si l'un des deux manque (par exemple « Gérer les salons »), la zone passe en lecture seule avec l'explication.
4. Droits du site (`discord.*`, jamais accordés automatiquement) : `roles.view|manage|assign`, `channels.manage`, `welcome.manage`, `tickets.view|handle|manage`, `recruitment.view|review|manage`, `voice.manage`, `stats.view`, `backup.view|create|restore`, `settings.manage`.

## 2. Les neuf onglets

| Onglet | À quoi il sert | À savoir |
| --- | --- | --- |
| **Rôles** | Liste, création, modification (nom, séparation, mentionnable), duplication, suppression, comparaison de deux rôles, attribution ou retrait à un membre | Le droit Administrateur n'est jamais accordé depuis le site. « Mesurer l'impact » compte les membres concernés avant d'enregistrer. Les rôles protégés et ceux au-dessus de vous ou du bot sont intouchables. |
| **Salons** | Arborescence par catégorie, création, duplication, suppression (avec confirmation), déplacement par glisser-déposer | Les boutons de ligne n'apparaissent que si vous avez le droit de gérer les salons. Les salons « Utilisé par le site » ou protégés demandent plus de prudence. |
| **Accueil** | Message d'arrivée et de départ (aperçu PC/téléphone), règlement publié dans un salon, parcours d'étapes, rôles en libre-service | Enregistrer avant de publier le règlement. Chaque étape doit avoir un titre. Variables disponibles : `{membre}`, `{serveur}`, `{nombre}`, `{date}`. |
| **Tickets** | Demandes privées ouvertes depuis Discord : prise en charge, priorité, fermeture avec confirmation, réouverture ; catégories et panneau d'ouverture | 3 tickets ouverts maximum par membre. Les catégories « Confidentiel » ne sont visibles que de leurs gestionnaires. « Publier le panneau » envoie le bouton d'ouverture dans le salon choisi. |
| **Recrutement** | Candidatures déposées depuis Discord : réponses lisibles, note interne, Accepter / Mettre en attente / Refuser ; questions, messages et rôle donné à l'acceptation | Les notes internes demandent le droit « relire ». Un refus ou une acceptation envoie le message paramétré (vide = motif seulement). Aucune réponse de candidature n'est affichée dans un salon. |
| **Vocal** | Salons vocaux temporaires : salon déclencheur, catégorie, modèle de nom, limites | Un membre = un salon à la fois. Le bot supprime le salon quand il est vide, sauf si l'occupation est inconnue. |
| **Statistiques** | Courbes par jour (membres, arrivées, départs, minutes de vocal, tickets) et classements par salon | **Compteurs agrégés** : aucun contenu de message, aucun suivi par membre. Durée de conservation réglable (7 à 730 jours, 90 par défaut). |
| **Sauvegardes** | Sauvegarde de la **structure** (rôles, salons, réglages autorisés), comparaison, simulation de restauration, export/import, historique des modifications | Aucune donnée de membre ni message. La restauration ne supprime jamais rien, exige une simulation, une sélection, une phrase de confirmation et crée d'abord une sauvegarde de sécurité. |
| **Réglages** | Interrupteur des modifications, durée de conservation des statistiques, rôles et salons protégés | Les listes protégées ne se modifient que par un administrateur principal. |

## 3. Scénarios courants

- **Ouvrir un salon d'accueil** : Salons → créer → Accueil → choisir le salon → Enregistrer → publier le règlement.
- **Recevoir des candidatures** : Recrutement → configurer questions et messages → Enregistrer → « Publier le bouton » dans le salon voulu.
- **Prendre en charge un ticket** : Tickets → Prendre → répondre dans Discord → Fermer (confirmer) ; il peut être rouvert.
- **Restaurer une structure** : Sauvegardes → choisir → Simuler → cocher les éléments → saisir la phrase de confirmation. Rien n'est supprimé.

## 4. Limites connues

Jamais testé avec un vrai serveur Discord (faux Discord uniquement). Les droits propres aux salons d'un rôle ne sont pas tous inspectés. L'interrupteur n'empêche pas les actions déclenchées par les membres eux-mêmes (ouvrir un ticket, déposer une candidature). Détail : `docs/RAPPORT-13-7-5-SERVER-MANAGER.md`.
