# Étude — intégration des six médailles communautaires (13.7.5)

**Question posée** : intégrer les six médailles communautaires sans emplacement (`medaille-arrivees`, `-fidelite`, `-entraide`, `-parole`, `-vocal`, `-batisseur`) au système existant de progression et de récompenses, **sans surveillance individuelle des membres** et **sans nouveau système redondant**.

## Ce qui existe déjà

- PROGRESSION (13.3) : niveaux 1-100, trophées par catégorie, titres, défis, objectifs collectifs, saisons. Chaque catégorie de trophée a déjà son illustration (`DISTINCTION_BY_CATEGORY`, `premium-art.ts`) : Ancienneté, Participation, Opérations, Contributions, Académie, Connaissances, Coopération, Objectifs collectifs…
- Les statistiques du SERVER MANAGER (13.7.5) sont des **compteurs agrégés par jour** (serveur et par salon). Elles ne contiennent jamais le contenu d'un message ni un compteur par membre.

## Décision par médaille

| Médaille | Mesure possible | Décision | Raison |
| --- | --- | --- | --- |
| `arrivees` | arrivées du jour (compteur de serveur) | **Placée** : carte « Arrivées » des statistiques | donnée agrégée, aucune donnée individuelle |
| `vocal` | minutes vocales (compteur de serveur) | **Placée** : carte « Minutes en vocal » | agrégée |
| `parole` | messages par salon (compteur de salon) | **Placée** : « Salons les plus actifs » | agrégée par salon, jamais par membre |
| `entraide` | tickets fermés (compteur de serveur) | **Placée** : carte « Tickets fermés » | agrégée |
| `fidelite` | effectif du serveur | **Placée** : carte « Membres » | agrégée |
| `batisseur` | — | **Non placée** | voir ci-dessous |

## Ce qui n'a PAS été fait, volontairement

1. **Aucune médaille individuelle « parole » ou « vocal »** : elle exigerait de compter les messages ou les minutes vocales **par membre**, c'est-à-dire de la surveillance d'activité individuelle. Le SERVER MANAGER ne collecte que des compteurs de serveur et de salon ; ce choix est conservé.
2. **Aucun nouveau système de récompenses** : pas de table, pas de règle d'attribution, pas de permission. Un membre ne reçoit rien de ces médailles.
3. **`batisseur`** : aucune mesure agrégée n'a de sens sans se rapprocher d'une contribution individuelle. Le seul usage cohérent serait une illustration alternative d'un trophée **existant** de la catégorie « Opérations » ou « Académie » (déjà couverte par `distinction-operations` / `distinction-academie`) : redondant, donc non intégré.

## Piste ultérieure (non implémentée, à décider par l'utilisateur)

Si l'on veut des médailles « de clan » dans PROGRESSION : les rattacher à des **objectifs collectifs** existants (`CollectiveGoal`), par exemple « 50 arrivées en 30 jours » ou « 500 minutes de vocal collectives », avec la médaille correspondante affichée sur l'objectif. Le moteur d'objectifs collectifs existant suffit ; seules les données agrégées de `CommunityStatDaily` seraient lues. Cela demande un accord explicite (nouvelle mesure source pour un objectif) et n'a pas été fait dans cette phase.

Aucune dépense graphique : les six illustrations étaient déjà au manifeste.
