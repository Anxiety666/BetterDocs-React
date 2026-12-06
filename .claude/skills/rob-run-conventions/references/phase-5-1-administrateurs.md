<!-- Déplacé à l'identique depuis robrun/CLAUDE.md (lignes 239-248 avant allègement). -->

## Conventions de la phase 5.1 (plusieurs administrateurs principaux)

- **Source unique** : `packages/core/src/principal-admins.ts` (`resolvePrincipalAdmins`, `isPrincipalAdmin`). Configuration web : `adminDiscordUserIds` (≥ 1 obligatoire, le site refuse de démarrer sinon) ; bot : `ownerDiscordIds` (facultatif). `ownerDiscordId` (bot) n'est qu'un champ de compatibilité (premier identifiant) : **ne pas l'utiliser**.
- **Variables** : `ADMIN_DISCORD_USER_IDS` (virgules, 17–20 chiffres, 20 au plus, doublons supprimés, virgule finale tolérée) ; l'ancienne `ADMIN_DISCORD_USER_ID` seule reste valable. **Si les deux existent, la liste fait foi et l'ancienne est IGNORÉE** (jamais d'union : retirer quelqu'un de la liste doit suffire). Un élément invalide invalide **toute** la liste (échec fermé) ; les messages ne contiennent jamais la valeur.
- **Appartenance au serveur obligatoire** : jamais de test d'identifiant sans appartenance. `resolveAccess` renvoie `not_in_guild` avant de calculer `isOwner` ; la connexion vérifie le membre ; la vue des permissions et la fiche membre exigent `inGuild`. Discord injoignable = aucun privilège (comme pour tout le monde).
- **Jamais modifiable depuis le site ni Discord** : aucune table, route, commande ni composant ne lit ou n'écrit la liste (test d'analyse statique `phase51-admins.test.ts`). Changer le `.env` puis redémarrer web ET bot.
- **Traçabilité** : `isOwner` n'est qu'un booléen d'autorité ; chaque écriture (audit, contributions, trésorerie) porte l'identifiant et le pseudo de l'**auteur réel**. Ne jamais journaliser « administrateur » de façon anonyme.
- **Appels** : `ResolveDeps`/`CommandEnv` prennent `ownerDiscordIds: readonly string[]` ; `guardApi` passe `deps.config.adminDiscordUserIds`. Docker Compose : `ADMIN_DISCORD_USER_IDS: ${ADMIN_DISCORD_USER_IDS:-${ADMIN_DISCORD_USER_ID:?…}}` (l'un des deux est obligatoire).
- **doctor** : un contrôle d'appartenance **par administrateur** (échec seulement si aucun n'est présent, avertissement sinon), avertissement si l'ancienne variable est ignorée, refus des valeurs d'exemple.
