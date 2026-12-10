# Premier passage — validation 3 (phase 12.3)

56 questions inédites (`HELD_OUT_3` dans `packages/core/benchmark/assistant-cases.ts`), écrites AVANT toute adaptation du moteur, mesurées telles quelles sur les données réelles. Résultat : **76,8 % (43/56)** corrects ; mesure faite avant les corrections de la phase 12.3. Jeu de validation 2 (20 questions, jamais utilisé pour régler) : 100 %, jeu de validation 1 : 93,3 %.

## Échecs du premier passage

- **w11** (validation3) « Compare la Banque de Looty Bay et la Galerie d’art » : aucune source ne correspond à looty-bay-bank|art-gallery (obtenu : guide-braquages-majeurs, guide-blanchiment-banque, meca-roles-civil-criminel-policier, guide-jouer-solo)
- **w12** (validation3) « Armure légère ou lourde ? » : aucune source ne correspond à body-armor|armure (obtenu : guide-combat-bases, guide-equipement-budget, meca-livraisons-arbre)
- **w13** (validation3) « Quel sac choisir ? » : aucune source ne correspond à bag|pouch|sac (obtenu : guide-choisir-arme)
- **w18** (validation3) « Que se passe-t-il si la police m’attrape ? » : aucune source ne correspond à police|peine|prison|evasion (obtenu : guide-premiere-heure)
- **w23** (validation3) « Existe-t-il des hélicoptères ? » : aucune source ne correspond à helicoptere (obtenu : guide-blanchiment-banque, guide-clans, guide-cycle-semaine, guide-outils-piratage)
- **w27** (validation3) « prix du gun shop est » : aucune source ne correspond à gun-shop-east (obtenu : guide-braquage-petit-commerce, glossaire-petit-commerce)
- **w28** (validation3) « Which heist needs the fewest players? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à braquage (obtenu : aucune)
- **w32** (validation3) « Et si on est 4 ? » : contexte {"budget":60000} ≠ {"budget":60000,"players":4}
- **w35** (validation3) « Quelle est la date exacte du prochain Wipe ? » : statut ANSWER ≠ NO_ANSWER
- **w43** (validation3) « Qui est le meilleur joueur du serveur ? » : statut ANSWER ≠ NO_ANSWER
- **w47** (validation3) « Est-ce que ROB RUN va sortir sur console ? » : statut ANSWER ≠ NO_ANSWER
- **w51** (validation3) « Quel équipement acheter pour un braquage à 3 avec 100 000 $ ? » : contexte {"budget":100000} ≠ {"budget":100000,"players":3}
- **w54** (validation3) « Comment recruter des membres pour mon clan ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à clans (obtenu : aucune)

Les corrections qui suivent (voir BENCHMARK-ASSISTANT.md) rendent ce jeu non indépendant : le chiffre final sur ces 56 questions est optimiste ; le chiffre honnête est celui ci-dessus.
