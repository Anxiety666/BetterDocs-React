# Rapport — Phase 6 : annonces Discord et refonte visuelle

Deux commits distincts sur `claude/robrun-phase1-infra-auth-ex6u8m` : `795ec2d` (annonces → Discord) et `7f7d01c` (refonte visuelle, interface seule).

## 1. Annonces publiées sur Discord (détail : `ANNONCES-DISCORD.md`)
- Le **site écrit une file** (`AnnouncementDiscord`), le **bot l'exécute** avec son jeton existant : aucun webhook externe. Salon choisi dans Administration → Configuration (jamais fourni par le client d'une annonce).
- Par annonce : « site uniquement » ou « site + Discord », **aperçu exact** de l'embed avant publication (même constructeur que l'envoi), mention de rôle **uniquement sur demande explicite**, statuts en attente / publiée / erreur, bouton **Réessayer**, modifications et retraits/archivages répercutés sur le message.
- **Confidentialité (impératif)** : une annonce ciblée par rôles n'est publiée que dans un salon **réservé** aux rôles ciblés (calcul des permissions Discord, fermé par défaut ; refus si @everyone, un autre rôle ou un membre y a accès). Revérifiée à chaque envoi/modification et par un balayage toutes les 5 min ; sinon message retiré / publication en erreur. Les salons « annonces » (type 5) sont refusés pour du ciblé.
- Droits du bot strictement nécessaires : Voir le salon, Envoyer des messages, Intégrer des liens (vérifiés avant d'accepter un salon).
- Anti-doublon (verrou, nonce stable, version désirée), mentions neutralisées (jamais @everyone/@here, un seul rôle explicite autorisé).
- Revue `security-reviewer` : 2 failles confirmées corrigées + durcissements, tests ajoutés.

## 2. Refonte visuelle (Unslop)
Direction : « registre noir » — graphite/noir, **un seul rouge** (cachet), rouge « signal » éclairci calculé pour le contraste ; titres en Newsreader, texte Geist (polices auto-hébergées, aucune requête externe) ; suppression des capitales espacées, du motif hazard, des dégradés ; navigation latérale à liseré ; connexion en deux volets ; animations courtes (réduction de mouvement respectée) ; chiffres tabulaires pour les montants. Toutes les pages reprises via les jetons et classes communes (tableaux, formulaires, boutons, modales, états, retours).
Captures : `docs/captures-phase-6/avant/` et `docs/captures-phase-6/apres/` (bureau, tablette, téléphone ; 0 erreur console).

## 3. Vérifications
- Suite complète : **874 tests** verts ; web sous rôle restreint `robrun_app` : 533/533 ; `npm run build`, ESLint, Prettier, typecheck OK ; `npm audit --omit=dev` : 0 vulnérabilité.
- Migration `20261212090000_phase6_announcement_discord` **additive** (nouveaux types/tables, rien de modifié) ; `migrate diff` : aucune dérive.
- Test de trésorerie préexistant rendu indépendant du jour d'exécution (il échouait les lundis/mardis) — assertions inchangées.
- Aucun message envoyé au vrai Discord : tout validé avec le **faux Discord** (ne remplace pas un test réel).

## 4. Actions à faire sur Railway / Discord
1. **Ordre de déploiement** : le push déclenche `migrate` (migration additive) puis web et bot. Ancien web/bot restent compatibles avec le nouveau schéma.
2. Le rôle restreint reçoit ses droits sur les nouvelles tables via le script de `migrate` (déjà exécuté à chaque déploiement).
3. **Discord** : sur le salon de destination, donner au rôle du bot **Voir le salon, Envoyer des messages, Intégrer des liens** (rien d'autre, pas Administrateur). Pour des annonces ciblées : salon **privé**, visible seulement des rôles ciblés (et du bot).
4. Site → Administration → Configuration : choisir le salon ; le site refuse un salon où le bot manque de droits.
5. Premier essai réel conseillé : annonce non ciblée « site + Discord » dans un salon de test, puis une annonce ciblée (doit être refusée dans un salon public).

## 5. Limites
Aucune validation face à un vrai Discord ; rendu visuel contrôlé sur Chromium uniquement (pas Safari/Firefox).
