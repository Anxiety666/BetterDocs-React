# Audit des animations, transitions et célébrations (phase 13.7)

Principe : un seul mouvement court par événement, jamais en boucle (hors indicateur « live » et squelettes), jamais sur `width/height/top/left`, une courbe unique `--ease-out`. Tout est désactivé par `prefers-reduced-motion: reduce` (règle globale `globals.css`) et par la préférence du site `data-motion='reduce'` (atelier d'identité).

| Moment | Mécanisme | Durée | Réduction de mouvement |
| --- | --- | --- | --- |
| Entrée de page | `#contenu > *` fondu + montée de 8 px, décalage 50 ms (6 blocs max) | 420 ms | animations ramenées à 0,01 ms |
| Survol des tuiles de lien | légère élévation + ombre teintée de l'univers ; **nouveau** : l'icône de la tuile grossit de 6 % | 180–220 ms | absent |
| Boutons | couleur/bordure, appui `scale(0.98)` | 150 ms | transitions 0,01 ms |
| Notification (toast) | **nouveau** `toast-in` : fondu + montée de 10 px | 240 ms | absent |
| Déblocage d'un trophée | reflet unique `prog-sheen` + `prog-pop` sur l'illustration | 1,1 s / 520 ms | absent |
| Montée de niveau | `lvl-rise` (numéro), `lvl-ring` (anneau qui s'étend et s'efface), `reward-reveal` | 700 ms / 1,1 s | absent |
| Chargement de page | squelette `.skeleton` + bandeau `fond-chargement` (pulsation lente) | boucle sobre | pulsation désactivée |
| Barre d'expérience | transition de largeur de la **barre de remplissage** (seule exception, élément isolé) | court | `transition: none` |
| Médaille rare | halo `medal-aura` | — | absent |

Performance mobile : aucune animation de propriété de mise en page, `transform`/`opacity` seulement ; aucun effet de flou animé. Les captures iPhone SE / Pixel 7 ne montrent aucun défilement saccadé en environnement émulé (mesure indicative, pas un appareil réel).

Limites : la navigation côté client de Next ne permet pas la transition de vue entre documents (API View Transitions) sans changement de routage ; l'entrée de page CSS en tient lieu. Pas d'animation sonore ni de confettis, par choix (sobriété demandée).
