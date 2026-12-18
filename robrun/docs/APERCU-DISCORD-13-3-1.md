# Aperçu des embeds Discord — progression (phase 13.3.1)

Réponses **réelles** des gestionnaires du bot (faux Discord, membres FICTIFS, base de test), jamais envoyées à Discord. Régénération : `ZOBBOT_PREVIEW_DUMP=1 npx vitest run apps/web/test/phase1331-discord-preview` puis `node zobbot-preview/render.mjs` et `node zobbot-preview/progression-md.mjs` (depuis `tools/`).

Planches : `docs/captures-zobbot/groupe-progression-ordinateur.png` et `groupe-progression-telephone.png`.

Points de la 13.3.1 : hiérarchie (titre, niveau, barre, trophées récents), « Prochaines récompenses » sans pourcentage nul ni titre lointain, pied **sans mention financière** (`PROGRESSION · mise à jour par le site`), boutons du site vers la bonne vue, `/profil` enrichi d’une fiche de progression (seul le pied financier d’origine reste sur l’embed financier).

## Progression — /niveau · nouvelle recrue

> **🏆 Votre progression**
> **Niveau 1** · Recrue
> ▱▱▱▱▱▱▱▱▱▱ 0 / 5 pour le niveau 2
> Expérience **0** · Cette semaine **+0** · Trophées **0/17**
> 
> **Prochaines récompenses**
> • **Niveau 2** — 0/5
> 
> **Et ensuite ?** `/succes`, `/defis` ou `/objectifs` pour le détail.
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Ouvrir PROGRESSION] [Trophées] [Défis]

## Progression — /succes · nouvelle recrue

> **🏆 Accomplissements · 0/17**
> > 💡 Les accomplissements secrets se révèlent quand vous les débloquez.
>
> **Ancienneté · 0/1**
> _Rien encore_
>
> **Participation · 0/1**
> _Rien encore_
>
> **Opérations · 0/3**
> _Rien encore_
>
> **Finances · 0/1**
> _Rien encore_
>
> **Contributions · 0/1**
> _Rien encore_
>
> **Académie · 0/4**
> _Rien encore_
>
> **Connaissances · 0/2**
> _Rien encore_
>
> **Coopération · 0/1**
> _Rien encore_
>
> **Progression personnelle · 0/2**
> _Rien encore_
>
> **Événements spéciaux · 0/1**
> _Rien encore_
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Galerie des trophées] [Titres] [Vue d’ensemble]

## Progression — /defis · nouvelle recrue

> **⚔️ Défis**
> **Mois d’opérations** · Mensuel
> ▱▱▱▱▱▱▱▱▱▱ 0/3 · +60 pts
> 
> **Mois d’étude** · Mensuel
> ▱▱▱▱▱▱▱▱▱▱ 0/3 · +80 pts
> 
> **Un geste pour la banque** · Mensuel
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +25 pts
> 
> **Premier pas** · Permanent
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +20 pts
> 
> **Cap sur le diplôme** · Permanent
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +100 pts
> 
> **Dix opérations** · Permanent
> ▱▱▱▱▱▱▱▱▱▱ 0/10 · +150 pts
> 
> **Sur le pont** · Hebdomadaire
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +20 pts
> 
> **Une leçon par semaine** · Hebdomadaire
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +20 pts
> 
> **Tête chercheuse** · Hebdomadaire
> ▱▱▱▱▱▱▱▱▱▱ 0/2 · +30 pts
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Ouvrir les défis]

## Progression — /titres · nouvelle recrue

> **🏆 Titres honorifiques**
> **Débloqués**
> • Nouvelle recrue
> 
> **À débloquer**
> • Studieux — Terminer 5 modules d’Académie.
> • Stratège — Terminer un parcours d’Académie en entier.
> • Érudit — Réussir 10 quiz.
> • Toujours présent — Effectuer 15 opérations.
> • Pilier du clan — Passer 180 jours dans le clan.
> • Bâtisseur — Contribuer à 3 objectifs collectifs.
> • Bienfaiteur — Faire valider 30 contributions.
> • Vétéran — Atteindre le niveau 30.
> 
> > 💡 Un titre est honorifique : il ne change ni grade, ni permissions, ni rôles Discord. L’équipement se fait sur le site.
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Équiper un titre]

## Progression — /objectifs · nouvelle recrue

> **⚔️ Objectifs du clan**
> Aucun objectif collectif pour le moment.
>
> **Cinquante présences**
> ▱▱▱▱▱▱▱▱▱▱ · Peu commun
>
> **Cent modules terminés**
> ▱▱▱▱▱▱▱▱▱▱ · Rare
>
> **Quinze membres formés**
> ▱▱▱▱▱▱▱▱▱▱ · Rare
>
> **Deux cent cinquante présences**
> ▱▱▱▱▱▱▱▱▱▱ · Épique
>
> **Trente présences en départ collectif**
> ▱▱▱▱▱▱▱▱▱▱ · Épique
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Voir les objectifs]

## Progression — /niveau · joueur confirmé

> **🏆 Votre progression**
> **Niveau 52** · Maître
> ▰▰▱▱▱▱▱▱▱▱ 40 / 175 pour le niveau 53
> Expérience **5 200** · Cette semaine **+5 200** · Trophées **6/17**
> 
> **Prochaines récompenses**
> • **Titre « Légende du clan »** — 52/75 (69 %)
> • **Niveau 53** — 40/175 (23 %)
> 
> **Et ensuite ?** `/succes`, `/defis` ou `/objectifs` pour le détail.
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Ouvrir PROGRESSION] [Trophées] [Défis]

## Progression — /succes · joueur confirmé

> **🏆 Accomplissements · 6/17**
> > 💡 Les accomplissements secrets se révèlent quand vous les débloquez.
>
> **Ancienneté · 1/1**
> • Fidèle au poste _(Commun)_ 1/5
>
> **Participation · 1/1**
> • Régulier _(Peu commun)_ 1/4
>
> **Opérations · 1/3**
> • Toujours présent _(Commun)_ 1/5
>
> **Finances · 0/1**
> _Rien encore_
>
> **Contributions · 0/1**
> _Rien encore_
>
> **Académie · 2/4**
> • Studieux _(Commun)_ 1/4
> • Diplômé _(Rare)_ 1/2
>
> **Connaissances · 1/2**
> • Érudit _(Commun)_ 1/4
>
> **Coopération · 0/1**
> _Rien encore_
>
> **Progression personnelle · 0/2**
> _Rien encore_
>
> **Événements spéciaux · 0/1**
> _Rien encore_
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Galerie des trophées] [Titres] [Vue d’ensemble]

## Progression — /defis · joueur confirmé

> **⚔️ Défis**
> **Mois d’opérations** · Mensuel
> ▱▱▱▱▱▱▱▱▱▱ 0/3 · +60 pts
> 
> **Mois d’étude** · Mensuel
> ▱▱▱▱▱▱▱▱▱▱ 0/3 · +80 pts
> 
> **Un geste pour la banque** · Mensuel
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +25 pts
> 
> **Premier pas** · Permanent
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +20 pts
> 
> **Cap sur le diplôme** · Permanent
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +100 pts
> 
> **Dix opérations** · Permanent
> ▱▱▱▱▱▱▱▱▱▱ 0/10 · +150 pts
> 
> **Sur le pont** · Hebdomadaire
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +20 pts
> 
> **Une leçon par semaine** · Hebdomadaire
> ▱▱▱▱▱▱▱▱▱▱ 0/1 · +20 pts
> 
> **Tête chercheuse** · Hebdomadaire
> ▱▱▱▱▱▱▱▱▱▱ 0/2 · +30 pts
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Ouvrir les défis]

## Progression — /titres · joueur confirmé

> **🏆 Titres honorifiques**
> **Débloqués**
> • Nouvelle recrue
> • Stratège
> • Vétéran
> • Maître tacticien
> 
> **À débloquer**
> • Studieux — Terminer 5 modules d’Académie.
> • Érudit — Réussir 10 quiz.
> • Toujours présent — Effectuer 15 opérations.
> • Pilier du clan — Passer 180 jours dans le clan.
> • Bâtisseur — Contribuer à 3 objectifs collectifs.
> • Bienfaiteur — Faire valider 30 contributions.
> • Légende du clan — Atteindre le niveau 75.
> • Titre secret — Conditions cachées.
> 
> > 💡 Un titre est honorifique : il ne change ni grade, ni permissions, ni rôles Discord. L’équipement se fait sur le site.
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Équiper un titre]

## Progression — /objectifs · joueur confirmé

> **⚔️ Objectifs du clan**
> Aucun objectif collectif pour le moment.
>
> **Cinquante présences**
> ▱▱▱▱▱▱▱▱▱▱ · Peu commun
>
> **Cent modules terminés**
> ▱▱▱▱▱▱▱▱▱▱ · Rare
>
> **Quinze membres formés**
> ▱▱▱▱▱▱▱▱▱▱ · Rare
>
> **Deux cent cinquante présences**
> ▱▱▱▱▱▱▱▱▱▱ · Épique
>
> **Trente présences en départ collectif**
> ▱▱▱▱▱▱▱▱▱▱ · Épique
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Voir les objectifs]

## Profil — /profil (fiche d’un autre membre) · joueur confirmé, vu par la direction

> **💰 Profil financier — veteran**
>
> **Argent rapporté**
> 0 pièces
> 0 transaction
>
> **Argent dépensé**
> 0 pièces
> 0 transaction
>
> **Bénéfice net**
> 0 pièces
>
> **Ratio de rentabilité**
> non classé
>
> **Statut**
> Non classé
>
> _EL ZOBIUM · argent virtuel du jeu_

> **🏆 Progression — veteran**
> **Niveau 52** · Maître
> ▰▰▱▱▱▱▱▱▱▱ 40 / 175 pour le niveau 53
>
> **Derniers trophées**
> • Fidèle au poste _(Commun)_
> • Régulier _(Peu commun)_
> • Toujours présent _(Commun)_
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Annuaire des membres]

## Profil — /profil (fiche d’un autre membre) · sa propre fiche

> **💰 Profil financier — veteran**
>
> **Argent rapporté**
> 0 pièces
> 0 transaction
>
> **Argent dépensé**
> 0 pièces
> 0 transaction
>
> **Bénéfice net**
> 0 pièces
>
> **Ratio de rentabilité**
> non classé
>
> **Statut**
> Non classé
>
> _EL ZOBIUM · argent virtuel du jeu_

> **🏆 Progression — veteran**
> **Niveau 52** · Maître
> ▰▰▱▱▱▱▱▱▱▱ 40 / 175 pour le niveau 53
>
> **Derniers trophées**
> • Fidèle au poste _(Commun)_
> • Régulier _(Peu commun)_
> • Toujours présent _(Commun)_
>
> _PROGRESSION · mise à jour par le site_

Boutons : [Ouvrir PROGRESSION]
