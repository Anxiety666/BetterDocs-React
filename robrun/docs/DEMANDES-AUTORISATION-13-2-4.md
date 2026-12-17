# Coordonnées officielles et demandes d'autorisation (phase 13.2.4)

Relevé du 17 décembre 2026, par recherche web et lecture de pages publiques. **Rien n'a été envoyé** : l'envoi (et l'identité de l'expéditeur) vous appartient. Le niveau de vérification de chaque coordonnée est indiqué honnêtement ; **aucune adresse n'a été devinée**.

## 1. Coordonnées trouvées

| Organisation | Ce qui est établi | Niveau | Comment les joindre |
| --- | --- | --- | --- |
| **Kefir** (éditeur et développeur de ROB RUN) | Éditeur et développeur : Kefir (fiche Discord du jeu). Société citée par un wiki de fans : « AP Kefir Limited », Limassol (Chypre). Le même wiki indique un centre d'aide Kefir et une adresse d'assistance sur la page Steam du jeu, et une page « partenariats » sur le site de Kefir. | Entité : **wiki communautaire, non vérifié**. Adresse : **non lue** (page Steam non consultée, sites kefir inaccessibles depuis ce poste). | Ouvrir la page Steam de ROB RUN → « Support » ou le centre d'aide de Kefir ; à défaut le formulaire « partenariats » du site de Kefir. Vérifier l'adresse sur la page officielle avant envoi. |
| **MetaForge** (`metaforge.app`) | Aucune adresse ni formulaire trouvé : le site et ses conditions sont derrière un contrôle Cloudflare (403) non contourné. Un résultat de recherche sur une société homonyme d'Afrique du Sud (`metaforge.co.za`) n'a **aucun lien établi** avec metaforge.app : à ne pas utiliser. | **Aucune coordonnée vérifiée** | Depuis un navigateur normal : pied de page de metaforge.app (lien Discord / contact), ou page « Contact ». |
| **Pollinations** (`pollinations.ai`) | Dépôt officiel `github.com/pollinations/pollinations` : Discord (`discord.gg/k9F7SyTgqn`), site pollinations.ai, aide `enter.pollinations.ai/help`. Licence du **logiciel** : MIT. Aucune adresse e-mail sur la page lue ; un résultat de recherche cite `hello@pollinations.ai` (non retrouvé sur la page : **à confirmer**). Aucune condition sur l'usage commercial des **images générées** trouvée. | Liens : **officiels**. E-mail : **à confirmer**. | Aide `enter.pollinations.ai/help` ou Discord ; `hello@pollinations.ai` seulement après confirmation. |

## 2. Brouillons de demandes (anglais)

Remplacez les crochets. Ne joignez ni identifiant Discord, ni donnée de membre.

### 2.1 À Kefir (droits sur les images de ROB RUN)

> **Subject:** Permission request — displaying ROB RUN item icons in a private fan companion tool
>
> Hello,
>
> I run a small private companion website and Discord bot for a ROB RUN player community (about [N] members, invitation-only, no advertising, no sales, no payment). It helps players look up items, compare weapons and prepare sessions.
>
> We currently show only original silhouettes. We would like your **written permission** to display the official **inventory icons of in-game items** (weapons, ammunition, equipment, vehicles, keys…) next to the item names, in the website and in bot embeds. Specifically:
> 1. Is there a fan-content / community-content policy we should follow? If so, could you point us to it?
> 2. May we store optimised copies (WebP, up to 384 px) of the item icons on our own server, with attribution such as “ROB RUN is a game by Kefir; images © their owners”?
> 3. Are 3D models or textures available under any licence for non-commercial use? (We will not extract them.)
> 4. Any conditions (attribution wording, removal on request, restrictions on Discord embeds)?
>
> We will not use anything until we receive your answer, and we will remove any image on request.
>
> Thank you,
> [Name / community name] — [contact]

### 2.2 À MetaForge (images et données)

> **Subject:** Permission request — item icons hosted on static.metaforge.app / API credit
>
> Hello,
>
> We use your public ROB RUN items API (with a visible link to metaforge.app, caching, a User-Agent and the rate limit) for a private community companion site. Your terms say the in-game assets belong to their owners, so we have **not** downloaded any image.
>
> Could you tell us: (1) whether the icon files referenced by the `icon` field may be copied to our own server for non-commercial display, and under which attribution; (2) whether you hold or know of a permission from the publisher; (3) the best way to report items whose icon key is shared by several items (e.g. `defense_module_1`)?
>
> Thank you,
> [Name] — [contact]

### 2.3 À Pollinations (conditions des images générées)

> **Subject:** Terms for outputs of flux.2-pro via your API — ownership and permitted use
>
> Hello,
>
> We generated a small number of original illustrations and icons (not depicting any third-party game asset) with `black-forest-labs/flux.2-pro` through your API, for a private community site. We could not find a statement of terms for the **generated outputs**. Could you confirm: (1) who owns / may use the outputs and whether use on a (non-commercial) website and in Discord messages is permitted; (2) whether any attribution is required; (3) whether the underlying model licence adds restrictions we must pass on?
>
> Thank you,
> [Name] — [contact]

## 3. En attendant les réponses (le développement ne dépend pas d'elles)

- Le site affiche les silhouettes originales ; rien d'incertain n'est déployé.
- Dès qu'une autorisation écrite arrive : déposer les fichiers dans un dossier, `npm run assets:import -- --dir=<dossier> --apercu` (aperçu, aucune écriture), puis `--appliquer`, puis validation groupée dans `/admin/ressources` en décrivant l'autorisation reçue.
- Si Kefir refuse : les 37 icônes « objets du jeu » de la revue des 158 icônes restent des silhouettes, sans dépense (`docs/ICONES-REVUE-158-13-2-4.md`).
