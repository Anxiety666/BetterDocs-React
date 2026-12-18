import { getPermissionDefinition, type CommandOptionSpec, type HelpEntry } from '@robrun/core';

/**
 * Fiches d'aide par commande (phase 12.7) : à quoi ça sert, exemples concrets, options, qui peut l'utiliser.
 * Présentation seulement : les droits réels restent ceux du catalogue (recalculés à chaque utilisation).
 */
export const COMMAND_EXAMPLES: Record<string, string[]> = {
  profil: ['/profil', '/profil joueur:@Aigle'],
  finances: ['/finances periode:Cette semaine'],
  classement: ['/classement tri:Rentabilité periode:Ce mois-ci'],
  historique: ['/historique joueur:@Aigle type:Rapporté'],
  rapporte: ['/rapporte joueur:@Aigle montant:25000 commentaire:Braquage de samedi'],
  depense: ['/depense joueur:@Aigle montant:8000 commentaire:Achat de munitions'],
  banque: ['/banque periode:Ce mois-ci'],
  recette: ['/recette montant:50000 categorie:Butin du clan'],
  decaissement: ['/decaissement montant:12000 categorie:Matériel'],
  serveurs: ['/serveurs', '/serveurs region:Europe type:Nouveaux joueurs'],
  wipe: ['/wipe infos', '/wipe planifier date:20/12/2026 heure:20:30', '/wipe annoncer'],
  joueurs: ['/joueurs'],
  actualites: ['/actualites nombre:3'],
  question: ['/question Quelle arme prendre avec 50k de budget ?', '/question Que contient le braquage de la banque ?'],
  guide: ['/guide sujet:Police et recherche'],
  item: ['/item nom:Painkillers'],
  cle: ['/cle nom:Yacht Key'],
  arme: ['/arme nom:Harris 500', '/arme budget:50k portee:Courte distance'],
  comparer: ['/comparer a:Harris 500 Mk1 b:PDW90 Mk1'],
  braquage: ['/braquage nom:Looty Bay Bank', '/braquage joueurs:3 budget:80k niveau:Débutant'],
  loot: ['/loot nom:Jewelry Store: East'],
  rentabilite: ['/rentabilite budget:50k joueurs:3'],
  vehicule: ['/vehicule budget:100k'],
  base: ['/base sujet:Premiers aménagements'],
  recherche: ['/recherche sujet:Armes'],
  carte: ['/carte lieu:Looty Bay Bank'],
  astuce: ['/astuce sujet:Argent'],
  debutant: ['/debutant'],
  police: ['/police sujet:Alarmes'],
  prison: ['/prison sujet:Évasion'],
  equipement: ['/equipement budget:80k style:Discret'],
  progression: ['/progression objectifs:Harris 500, Looty Bay Bank'],
  niveau: ['/niveau'],
  succes: ['/succes'],
  defis: ['/defis'],
  titres: ['/titres'],
  objectifs: ['/objectifs'],
  site: ['/site'],
  aide: ['/aide'],
};

/** Commande réservée au staff : elle écrit des données, ou exige un droit sensible / d'administration / de création-modification. */
export function isStaffCommand(entry: HelpEntry): boolean {
  if (entry.spec.writes) return true;
  return entry.spec.required.some((permission) => {
    const def = getPermissionDefinition(permission);
    return Boolean(def && def.kind !== 'view');
  });
}

function flattenOptions(options: readonly CommandOptionSpec[], prefix = ''): string[] {
  return options.flatMap((o) => {
    if (o.options && o.options.length > 0)
      return [`**${prefix}${o.name}** — ${o.description}`, ...flattenOptions(o.options, `${o.name} › `)];
    return [
      `**${prefix}${o.name}** ${o.required ? '(obligatoire)' : '(facultatif)'} — ${o.description}${o.autocomplete ? ' _Des suggestions s’affichent pendant la saisie._' : ''}`,
    ];
  });
}

function chunk(lines: string[], max = 1000): string[] {
  const out: string[] = [];
  let cur = '';
  for (const l of lines) {
    const line = l.length > max ? `${l.slice(0, max - 1)}…` : l;
    if (cur !== '' && cur.length + 1 + line.length > max) {
      out.push(cur);
      cur = line;
    } else cur = cur === '' ? line : `${cur}\n${line}`;
  }
  if (cur !== '') out.push(cur);
  return out;
}

export interface CommandSheet {
  title: string;
  description: string;
  fields: { name: string; value: string; inline?: boolean }[];
}

export function commandSheet(entry: HelpEntry): CommandSheet {
  const spec = entry.spec;
  const staff = isStaffCommand(entry);
  const options = flattenOptions(spec.options);
  const rights = spec.required
    .map((k) => getPermissionDefinition(k)?.label)
    .filter((x): x is string => Boolean(x))
    .join(' · ');
  const notes = [
    spec.writes
      ? '✋ Demande une **confirmation** avant d’enregistrer : rien n’est écrit sans votre accord.'
      : '👀 Lecture seule : cette commande ne modifie rien.',
    spec.shareable
      ? '🔒 La réponse est **privée** par défaut ; elle ne peut être publiée dans le salon que si un administrateur l’a autorisé.'
      : null,
  ].filter((x): x is string => x !== null);
  const extra = spec.considered
    .map((k) => getPermissionDefinition(k))
    .filter((d): d is NonNullable<typeof d> => Boolean(d && d.kind !== 'view'))
    .map((d) => d.label);
  if (extra.length > 0) notes.push(`🛡️ Certaines actions demandent en plus : ${extra.join(', ')}.`);
  const examples = COMMAND_EXAMPLES[spec.name] ?? [`/${spec.name}`];
  return {
    title: `/${spec.name}`,
    description: spec.description,
    fields: [
      {
        name: 'Pour qui',
        value: staff ? '🛡️ **Staff** — réservée aux responsables.' : '🎮 **Joueurs** — tout membre autorisé.',
        inline: true,
      },
      { name: 'Droit requis', value: rights || 'Aucun droit particulier', inline: true },
      { name: 'Comment l’utiliser', value: spec.usage },
      { name: 'Exemples à copier', value: examples.map((e) => `\`${e}\``).join('\n') },
      ...chunk(options).map((value, k) => ({ name: k === 0 ? 'Options' : 'Options (suite)', value })),
      { name: 'Bon à savoir', value: notes.join('\n') },
    ],
  };
}
