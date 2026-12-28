# SMART AUTOPILOT — identité graphique : réutilisation et catalogue chiffré

**Aucune génération n'a été lancée, aucune dépense faite.** Solde payant inchangé : 0,18625. Ce document est soumis à validation.

## 1. Déjà disponible (réutilisé, coût 0)

| Besoin | Ressource existante | Emplacement |
|---|---|---|
| Emblème SMART AUTOPILOT | `emb-automation` (32→512 px) | `apps/web/public/icons/` |
| Illustrations d'étapes (analyse, plan, installation) | `emb-discord-centre`, `emb-command`, `ticket-*`, `etat-*` | idem |
| Diagnostic (alerte, bloqué, attente) | `etat-*`, `erreur-verrou`, `erreur-serveur`, `erreur-introuvable` | idem |
| Synchronisation / réparation | `etat-direct`, `etat-repli`, `etat-reconnexion` (13.7.4) | idem |
| Succès / terminé | `recompense-*`, `trophee-*` | idem |
| Bannières Discord | `disc-tickets`, `disc-recrutement`, `disc-reglement`, `disc-vocal` (13.7.5) via `discord/icon-thumb.ts` | `public/` |
| Animations de progression | barre CSS `transition-[width]` déjà dans le plan ; aucune animation en boucle | code |

Toutes sont des illustrations ORIGINALES générées par IA, jamais des images du jeu. Le site reste privé.

## 2. Ressources manquantes (proposition, NON lancée)

Mode **Quest seul** (z-image-turbo, ≤ 1536²), coût mesuré sur les lots précédents ≈ 0,004 à 0,0055 Quest le rendu, reprises comprises ≈ ×2.

| Lot | Contenu | Rendus (avec reprises) | Coût estimé Quest |
|---|---|---|---|
| A. Identité | emblème AUTOPILOT dédié (1), variantes Surveillance / Assistance / Autonomie contrôlée (3) | 8 | 0,04 |
| B. Étapes d'installation | analyse, plan, création, activation, vérification, terminé (6) | 12 | 0,06 |
| C. États | synchronisation, réparation, arrêt d'urgence, reprise, simulation (5) | 10 | 0,05 |
| D. Bannières Discord | état-bot / alertes-techniques / bilans / classements / sondages (5) | 10 | 0,05 |
| E. Fond de page `/admin/autopilot` + fond mobile | 2 | 4 | 0,02 |
| **Total** | **22 ressources** | **44 rendus** | **≈ 0,22 Quest** (plafond proposé 0,30) |

Paiement : 0. Chaîne existante : `site-13-7-run.mjs` → `graphics-13-7-5-cutg.py` (fond vert). Rien n'est lancé sans votre accord explicite.
