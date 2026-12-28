# Dépenses graphiques 13.7.7 (SMART AUTOPILOT)

Autorisation : catalogue de 22 ressources, plafond strict **0,22 pollen Quest** après vérification du solde réel. Aucune recharge, aucun usage du solde payant.

| Mesure | Valeur |
| --- | --- |
| Solde Quest avant | 0,2265 |
| Solde Quest après | 0,1305 |
| **Dépensé (Quest)** | **0,096** sur 0,22 autorisés |
| Solde payant avant / après | 0,18625 / 0,18625 (inchangé) |
| Rendus | 22 retenus + 2 reprises (étape « activation » : symbole peu lisible ; bannière « sondages » : personnage au premier plan) = 24 rendus |
| Modèle | `tongyi-mai/z-image-turbo` (Quest seul, clé Quest vérifiée en direct) |
| Reste | 0,1305 Quest ; le reliquat du plafond d'étape (0,124) n'est pas dépensé |

Contenu retenu : emblème, 3 niveaux d'autonomie, 5 étapes d'installation, 6 états (synchronisation, réparation, arrêt d'urgence, réussite, erreur, simulation), 5 bannières Discord (`disc-etat-bot|alertes|bilans|classements|sondages`), 2 fonds (PC, téléphone). Détourage local vert (`graphics-13-7-5-cutg.py`), 0 échec. Illustrations ORIGINALES générées par IA, jamais des images du jeu ; site privé ; C2PA des originaux conservé. Provenance : `assets/illustrations/premium-13-7-7/provenance.json`.

Intégration : `AUTOPILOT_ICON` (`lib/premium-art.ts`) dans l'en-tête, les niveaux d'autonomie et l'arrêt d'urgence ; fond `fond-autopilot` ; bannières Discord attribuées aux automatisations technique/alertes/classements/sondage/bilans (`bannerForAutomation`). Non intégrés visuellement (disponibles, à relier lors d'une prochaine passe) : icônes d'étapes, états sync/réussite/erreur/simulation. Animations : aucune boucle ajoutée (mouvement sobre existant conservé).
