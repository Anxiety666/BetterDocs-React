# Rapport — Phase 11.1 : stabilisation et peaufinage final

## 1. Risques de la phase 11 corrigés

| Risque | Correction |
| --- | --- |
| Rappels absents de l'export/effacement | Export : `privateReminders` (refus, rappels reçus : type, statut, dates). Simulation d'effacement : lignes comptées. Effacement : `robrun_privacy_anonymize` enveloppée (`_p11`) ; envois et refus du membre supprimés, auteur retiré des envois qu'il a mis en file, envoi automatique coupé si le membre l'avait activé. |
| Conservation RGPD | Les rappels sont liés à l'appartenance au clan et supprimés avec la fiche. Aucune durée inventée : une purge à durée serait une décision à prendre par les administrateurs (double validation existante). |
| Doublons après plantage | Avant tout renvoi d'un envoi déjà tenté, le bot relit les 50 derniers messages de la conversation privée et cherche le repère « Rappel n° … » ; s'il le trouve, l'envoi est marqué envoyé sans renvoi. |
| Liste nominative | `reminders.manage` **et** `members.view` exigés (page, API, envoi par le bot). |
| Liens dans les textes | Domaines sans schéma, `www`, IP, formes déguisées (`[.]`, `(dot)`, `。`), invitations Discord, caractères invisibles ou bidirectionnels, NFKC ; revalidation au rendu. |
| Administrateur principal | Garde `reminders.manage` + `members.view` par construction, sans double validation (testé). |

### Limites de Discord (doublons)
Discord ne permet pas de garantir l'absence totale de doublons dans ces cas :
- plantage après l'envoi mais avant l'enregistrement, **et** plus de 50 messages plus récents dans la conversation, ou historique illisible (403/404) : seul le nonce Discord (dédoublonnage de courte durée) protège ;
- reprise après plus de quelques minutes : le nonce n'est plus pris en compte ;
- le membre a supprimé le message avant la reprise : il sera renvoyé une fois.

## 2. Site : mesures avant/après (audit automatique de 50 pages, ordinateur et téléphone)

`test-support/ui-audit-phase111.cjs` (cibles < 36 px, texte < 12 px, chiffres non alignés, noms/étiquettes/alt manquants, débordement).

| Mesure | Avant | Après |
| --- | --- | --- |
| Cibles tactiles trop petites | 1540 | 88 (liens soulignés dans des phrases, résumés) |
| Texte < 12 px | 70 | 0 |
| Chiffres non alignés | 52 | 0 |
| Sans nom / sans étiquette / sans alt / débordement | 0 | 0 |

Changements : menu latéral 44 px au téléphone (32 px au bureau), pied de page, bouton d'aide « ? » (zone agrandie), cases à cocher ≥ 20 px (24 px tactile), badges des permissions 12 px, tableau de trésorerie aligné à droite, **recherche rapide « Aller à une page »** (Ctrl/⌘ + K, « / », bouton dans la barre latérale et le menu mobile ; accents ignorés, clavier, ne propose que les pages autorisées). Pages déjà satisfaisantes non refaites.

## 3. Bot
Audit des 16 commandes : descriptions, options, choix et autocomplétion (catégorie) déjà conformes ; embeds unifiés (`embeds.ts`, `intel-embeds.ts`), erreurs via `errorEmbed`. Aucun changement nécessaire ; un test (`phase111-catalog.test.ts`) verrouille les limites Discord.

## 4. Limites
Aucun vrai Discord ni vrai message (faux Discord uniquement). Résultat de la CI GitHub non consultable depuis cet environnement.
