# Licences des illustrations générées (état vérifié le 2026-12-16)

Les 7 scènes (`assets/illustrations/originaux/`, versions optimisées `apps/web/public/scenes/`) ont été générées **via Pollinations** :
FLUX.2 Pro (Black Forest Labs, « BFL ») pour connexion, accueil, encyclopédie, académie, LIVE, renseignements ; **Seedream 5.0 Pro** (ByteDance/BytePlus) pour STRATEGY. Provenance par image : fichiers `.json` voisins (modèle, graine, prompt, coût).

Trois niveaux distincts : **licence du modèle**, **conditions de l'API (contrat entre le fournisseur et son client)**, **droits sur l'image produite**.

## Sources officielles lues (rendu navigateur, 2026-12-16)
| Document | Version |
| --- | --- |
| BFL Developer Terms of Service (API) `bfl.ai/legal/developer-terms-of-service` | révisé le 4 août 2026 |
| BFL Terms of Service (service grand public) `bfl.ai/legal/terms-of-service` | révisé le 1er août 2026 |
| BytePlus Terms of Service / Customer Agreement / Service Specific Terms (ModelArk) `docs.byteplus.com/en/docs/legal/…` | 19 novembre 2026 |
| Pollinations Terms (Myceli.AI OÜ) `pollinations.ai/terms` | 13 décembre 2026 |

## 1. FLUX.2 Pro (BFL)
- **Licence du modèle** : le modèle « FLUX.2 [dev] » (poids ouverts) est sous licence **non commerciale** ; elle **ne s'applique pas** à FLUX.2 Pro, accessible seulement par API. Aucun poids n'a été utilisé ici.
- **Conditions de l'API** (Developer Terms, art. 3 et 4) : « as between you and us, **you own all right, title, and interest in and to Output** » ; BFL « claims no ownership » et « **you and your End Users may use Outputs for your or their own personal or commercial purposes**, subject to any restrictions set forth in these Terms or applicable law ».
- **Restrictions utiles** : pas de deepfake ni d'imitation d'une personne réelle ; interdiction d'utiliser les sorties pour entraîner/affiner un autre modèle ; **interdiction de retirer ou d'altérer les « Content Credentials » (C2PA)** ; évaluer la sortie par une revue humaine ; aucune garantie de non-contrefaçon (« does not constitute any clearance »).
- **Le « Developer » du contrat est Pollinations, pas le clan** : les droits ci-dessus sont ceux de Pollinations envers BFL. Rien dans les documents lus n'indique que Pollinations les transmet expressément à ses utilisateurs.

## 2. Seedream 5.0 Pro (BytePlus)
- BytePlus définit « Output » (Customer Agreement) et conserve ses droits sur les services, modèles et documents (art. 6.1) ; **les documents lus n'attribuent pas expressément la propriété ni un droit commercial sur les sorties au client**, ils renvoient à la responsabilité du client (revue des sorties, conformité légale, art. ModelArk « MLP Output »). Une indemnisation PI existe seulement pour les modèles propres de BytePlus, sous conditions (notamment : client direct).
- Le filigrane invisible/étiquetage est exigé nommément pour d'autres produits (Lumina, Kickart, Dramagic), pas pour ModelArk ; l'image d'origine porte pourtant un **C2PA** (voir §4).
- Le contrat est entre BytePlus et son client direct (ici l'intermédiaire). **Statut : droits non établis par écrit pour le clan.**

## 3. Pollinations (intermédiaire)
- Conditions : l'utilisateur garde ses droits sur ses données soumises (§4) ; les sorties « peuvent être inexactes », à relire (§3) ; usages interdits (§5) : aucun ne s'applique ; §8 : « **Model licences vary; verify before commercial use** ». **Aucune clause ne dit à qui appartiennent les sorties ni ne garantit un usage commercial** ; pas d'indemnisation.
- Le statut juridique d'une image produite par IA (protection par le droit d'auteur) dépend du pays et n'est pas garanti.

## 4. Point technique : Content Credentials (C2PA)
- Les originaux **FLUX.2 Pro (JPEG)** ne contiennent pas de métadonnées C2PA détectées ; l'original **Seedream (STRATEGY)** en contient (`c2pa`, `jumb`).
- Les **versions optimisées WebP du site ne conservent aucune métadonnée** (Sharp). Les originaux avec C2PA restent intacts dans le dépôt et dans la livraison. Pour éviter tout reproche de retrait des Content Credentials, le site doit **indiquer visiblement** que les images sont générées par IA (mention à ajouter, cf. recommandations) et conserver les originaux.

## Conclusion (sans ambiguïté)
1. **Établi** : l'API BFL autorise, entre BFL et son client, l'usage personnel **et commercial** des sorties FLUX.2 Pro, sans acquisition de droit par BFL.
2. **Non établi** : la transmission de ces droits du client (Pollinations) au clan ; les droits sur la sortie Seedream ; la protection de ces images par le droit d'auteur.
3. **Usage actuel** : illustrations d'ambiance d'un site privé et gratuit du clan, sans revente ni redistribution : risque faible, mais **le caractère privé n'est pas une autorisation**. Décision : usage maintenu à titre de **démonstration**, pas de diffusion publique, pas de revente, pas d'extraction des images hors du site.
4. **Pour lever la réserve** : (a) obtenir de Pollinations (support/contact officiel) une confirmation écrite que les sorties FLUX.2 Pro et Seedream générées sur le compte du clan peuvent être utilisées commercialement ; (b) à défaut, remplacer l'illustration STRATEGY par une sortie FLUX.2 Pro ou un visuel dont les droits sont clairs ; (c) ajouter la mention « Illustrations générées par IA » sur le site.
