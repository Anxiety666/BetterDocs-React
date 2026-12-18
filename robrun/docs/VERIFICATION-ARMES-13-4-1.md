# Vérification des familles d’armes — 13.4.1

Généré par `npm run assets:armes` (hors ligne, relevé MetaForge du 2026-12-18). Les divergences sont **signalées, jamais corrigées par invention**.

- Armes : **46** · familles : **17**
- Séries de variantes : Mk1-Mk2-Mk3 → 13 famille(s) · Mk1-Mk2 → 3 famille(s) · Mk2 → 1 famille(s)
- Correspondance graphique : 46/46 associations sûres (fichier attendu `<icône>.webp`) · **images authentiques : 0/46** (droits non établis)
- Accessoires compatibles : **aucun champ dans la source** (non documenté, rien déduit)

| Famille | Type | Variantes | Munition (par type) | Identifiants / fichiers attendus | Divergences |
| --- | --- | --- | --- | --- | --- |
| AP Scalar | SMG | Mk1, Mk2, Mk3 | smg-ammo | `ap-scalar-mk1`→`apscalar_m1.webp`<br>`ap-scalar-mk2`→`apscalar_m2.webp`<br>`ap-scalar-mk3`→`apscalar_m3.webp` | — |
| CB45 | SMG | Mk1, Mk2, Mk3 | smg-ammo | `cb45-mk1`→`cb45_m1.webp`<br>`cb45-mk2`→`cb45_m2.webp`<br>`cb45-mk3`→`cb45_m3.webp` | — |
| DP-9 | Pistol | Mk1, Mk2 | pistol-ammo | `dp-9-mk1`→`dp9_m1.webp`<br>`dp-9-mk2`→`dp9_m2.webp` | — |
| DRM-14 | Assault Rifle | Mk1, Mk2, Mk3 | assault-rifle-ammo | `drm-14-mk1`→`drm14_m1.webp`<br>`drm-14-mk2`→`drm14_m2.webp`<br>`drm-14-mk3`→`drm14_m3.webp` | — |
| Harris 500 | Shotgun | Mk1, Mk2, Mk3 | shotgun-ammo | `harris-500-mk1`→`harris500_m1.webp`<br>`harris-500-mk2`→`harris500_m2.webp`<br>`harris-500-mk3`→`harris500_m3.webp` | — |
| JP-7 | SMG | Mk1, Mk2, Mk3 | smg-ammo | `jp-7-mk1`→`jp7_m1.webp`<br>`jp-7-mk2`→`jp7_m2.webp`<br>`jp-7-mk3`→`jp7_m3.webp` | — |
| KL-545 | Assault Rifle | Mk1, Mk2, Mk3 | assault-rifle-ammo | `kl-545-mk1`→`kl545_m1.webp`<br>`kl-545-mk2`→`kl545_m2.webp`<br>`kl-545-mk3`→`kl545_m3.webp` | — |
| LBR-44 | Pistol | Mk1, Mk2 | pistol-ammo | `lbr-44-mk1`→`lbr44_m1.webp`<br>`lbr-44-mk2`→`lbr44_m2.webp` | — |
| LM 249 | Assault Rifle | Mk2 | assault-rifle-ammo | `lm-249-mk2`→`lmg_m2.webp` | variante absente de la source : Mk1 (non inventée)<br>identifiant d’icône ≠ identifiant d’objet : lm-249-mk2 → lmg_m2 (association par identifiant d’icône, jamais par le nom) |
| MC-10 | SMG | Mk1, Mk2, Mk3 | smg-ammo | `mc-10-mk1`→`mc10_m1.webp`<br>`mc-10-mk2`→`mc10_m2.webp`<br>`mc-10-mk3`→`mc10_m3.webp` | — |
| ORDR-12 | Shotgun | Mk1, Mk2, Mk3 | shotgun-ammo | `ordr-12-mk1`→`ordr12_m1.webp`<br>`ordr-12-mk2`→`ordr12_m2.webp`<br>`ordr-12-mk3`→`ordr12_m3.webp` | — |
| PDW90 | SMG | Mk1, Mk2, Mk3 | smg-ammo | `pdw90-mk1`→`pdw90_m1.webp`<br>`pdw90-mk2`→`pdw90_m2.webp`<br>`pdw90-mk3`→`pdw90_m3.webp` | — |
| RC 5.56 | Assault Rifle | Mk1, Mk2, Mk3 | assault-rifle-ammo | `rc-5-56-mk1`→`rc556_m1.webp`<br>`rc-5-56-mk2`→`rc556_m2.webp`<br>`rc-5-56-mk3`→`rc556_m3.webp` | — |
| SR Reaper | Assault Rifle | Mk1, Mk2, Mk3 | assault-rifle-ammo | `sr-reaper-mk1`→`srreaper_m1.webp`<br>`sr-reaper-mk2`→`srreaper_m2.webp`<br>`sr-reaper-mk3`→`srreaper_m3.webp` | — |
| STAR-H | Assault Rifle | Mk1, Mk2, Mk3 | assault-rifle-ammo | `star-h-mk1`→`starh_m1.webp`<br>`star-h-mk2`→`starh_m2.webp`<br>`star-h-mk3`→`starh_m3.webp` | — |
| TAG-12K | Shotgun | Mk1, Mk2, Mk3 | shotgun-ammo | `tag-12k-mk1`→`tag12k_m1.webp`<br>`tag-12k-mk2`→`tag12k_m2.webp`<br>`tag-12k-mk3`→`tag12k_m3.webp` | — |
| Vulture 50 | Pistol | Mk1, Mk2 | pistol-ammo | `vulture-50-mk1`→`vulture50_m1.webp`<br>`vulture-50-mk2`→`vulture50_m2.webp` | — |

## Statistiques (champs de la source, par variante)

**AP Scalar** — Mk1 : dégâts 14, chargeur 25, portée 30 · Mk2 : dégâts 14, chargeur 25, portée 30 · Mk3 : dégâts 14, chargeur 45, portée 34
**CB45** — Mk1 : dégâts 14, chargeur 25, portée 34 · Mk2 : dégâts 14, chargeur 25, portée 34 · Mk3 : dégâts 14, chargeur 40, portée 40
**DP-9** — Mk1 : dégâts 18, chargeur 14, portée 20 · Mk2 : dégâts 18, chargeur 14, portée 20
**DRM-14** — Mk1 : dégâts 34, chargeur 10, portée 95 · Mk2 : dégâts 34, chargeur 10, portée 95 · Mk3 : dégâts 34, chargeur 20, portée 100
**Harris 500** — Mk1 : dégâts 9, chargeur 5, portée 7 · Mk2 : dégâts 9, chargeur 5, portée 7 · Mk3 : dégâts 9, chargeur 7, portée 9
**JP-7** — Mk1 : dégâts 15, chargeur 25, portée 27 · Mk2 : dégâts 15, chargeur 25, portée 27 · Mk3 : dégâts 15, chargeur 40, portée 31
**KL-545** — Mk1 : dégâts 15, chargeur 30, portée 45 · Mk2 : dégâts 15, chargeur 30, portée 45 · Mk3 : dégâts 15, chargeur 45, portée 50
**LBR-44** — Mk1 : dégâts 34, chargeur 6, portée 35 · Mk2 : dégâts 34, chargeur 6, portée 35
**LM 249** — Mk2 : dégâts 18, chargeur 200, portée 75
**MC-10** — Mk1 : dégâts 12, chargeur 20, portée 25 · Mk2 : dégâts 12, chargeur 20, portée 25 · Mk3 : dégâts 12, chargeur 40, portée 29
**ORDR-12** — Mk1 : dégâts 9, chargeur 6, portée 7 · Mk2 : dégâts 9, chargeur 6, portée 7 · Mk3 : dégâts 9, chargeur 8, portée 9
**PDW90** — Mk1 : dégâts 13, chargeur 50, portée 31 · Mk2 : dégâts 13, chargeur 50, portée 31 · Mk3 : dégâts 13, chargeur 50, portée 35
**RC 5.56** — Mk1 : dégâts 16, chargeur 30, portée 55 · Mk2 : dégâts 16, chargeur 30, portée 55 · Mk3 : dégâts 16, chargeur 50, portée 60
**SR Reaper** — Mk1 : dégâts 17, chargeur 20, portée 65 · Mk2 : dégâts 17, chargeur 20, portée 65 · Mk3 : dégâts 17, chargeur 40, portée 70
**STAR-H** — Mk1 : dégâts 21, chargeur 20, portée 50 · Mk2 : dégâts 21, chargeur 20, portée 50 · Mk3 : dégâts 21, chargeur 40, portée 55
**TAG-12K** — Mk1 : dégâts 9, chargeur 5, portée 8 · Mk2 : dégâts 9, chargeur 5, portée 8 · Mk3 : dégâts 9, chargeur 8, portée 10
**Vulture 50** — Mk1 : dégâts 36, chargeur 7, portée 40 · Mk2 : dégâts 36, chargeur 7, portée 40

## Points à relire

- **variante absente de la source** (1) : LM 249 (Mk1 (non inventée))
- **identifiant d’icône ≠ identifiant d’objet** (1) : LM 249 (lm-249-mk2 → lmg_m2 (association par identifiant d’icône, jamais par le nom))
