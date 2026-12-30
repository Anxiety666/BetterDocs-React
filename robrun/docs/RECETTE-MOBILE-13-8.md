# Recette fonctionnelle mobile — phase 13.8

Script : `tools/mobile-functional-13-8.mjs` (`BASE=http://localhost:3000 node tools/mobile-functional-13-8.mjs`, serveur de démonstration + faux Discord).
Appareils émulés (Playwright) : **iPhone SE** et **Pixel 7**, identité « propriétaire ».

| Contrôle                                                       | iPhone SE | Pixel 7 |
| -------------------------------------------------------------- | --------- | ------- |
| Feuille « Menu » s'ouvre, 48 liens, tient dans l'écran         | OK        | OK      |
| Échap ferme la feuille                                         | OK        | OK      |
| Recherche rapide : champ visible, résultats pour « arme »      | OK (3)    | OK (12) |
| Control Center : salon ouvert, compositeur visible et dans l'écran, saisie possible | OK | OK |
| Fenêtre d'opération : s'ouvre, Échap sur saisie modifiée demande confirmation       | OK | OK |

Débordement horizontal : 0 sur 12 pages × 2 appareils (accueil, automatisation, serveur, Control Center, encyclopédie, STRATEGY, COMMAND CENTER, opérations, membres, finances, autopilote, profil).

Limites : le clavier virtuel réel d'un téléphone n'est pas émulé (la zone visible rétrécit en vrai) ; les listes déroulantes natives, le toucher long et le défilement inertiel n'ont pas été vérifiés sur un vrai appareil. Résultats d'un serveur de développement.
