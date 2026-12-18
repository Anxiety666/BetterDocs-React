/**
 * Réglages du COMMAND CENTER : valeurs par défaut, bornes et explications (pur, importable par le navigateur). Chaque réglage dit à quoi
 * il sert, ce qu'il change, la valeur recommandée et le droit nécessaire : l'écran d'administration n'a aucun jargon technique.
 */
export interface CommandSettingsValues {
  /** Places proposées par défaut à la création d'une opération (vide = illimitées). Jamais imposé : modifiable à chaque création. */
  defaultCapacity: number | null;
  maxOpenSignups: number;
  recurrenceMaxCount: number;
  squadMaxMembers: number;
  /** Rappels proposés par défaut (minutes avant le début) ; vide = aucun rappel. Jamais imposé : modifiable à chaque création. */
  defaultReminderOffsets: number[];
}
/** Décalages autorisés pour les rappels (minutes avant le début). */
export const REMINDER_CHOICES = [
  { minutes: 1440, label: '24 h avant' },
  { minutes: 180, label: '3 h avant' },
  { minutes: 60, label: '1 h avant' },
  { minutes: 15, label: '15 min avant' },
  { minutes: 5, label: '5 min avant' },
  { minutes: 0, label: 'Au début' },
] as const;
export const COMMAND_SETTINGS_DEFAULTS: CommandSettingsValues = {
  defaultCapacity: null,
  maxOpenSignups: 8,
  recurrenceMaxCount: 12,
  squadMaxMembers: 12,
  defaultReminderOffsets: [],
};
export const COMMAND_SETTINGS_BOUNDS = {
  defaultCapacity: { min: 2, max: 200 },
  maxOpenSignups: { min: 1, max: 30 },
  recurrenceMaxCount: { min: 2, max: 52 },
  squadMaxMembers: { min: 2, max: 50 },
} as const;

export interface CommandSettingMeta {
  id: Exclude<keyof CommandSettingsValues, 'defaultReminderOffsets'>;
  label: string;
  unit: string;
  what: string;
  why: string;
  effect: string;
  recommended: string;
  requires: string;
}
export const COMMAND_SETTING_META: CommandSettingMeta[] = [
  {
    id: 'defaultCapacity',
    label: 'Places par défaut',
    unit: 'places',
    what: 'Nombre de places proposé quand on crée une opération. Laisser vide = places illimitées.',
    why: 'Gagne du temps à la création : le chef d’opération n’a plus à ressaisir la taille habituelle de l’équipe.',
    effect: 'Ne change aucune opération existante. Le chiffre est seulement pré-rempli ; on peut le modifier opération par opération.',
    recommended: 'Vide si vos opérations n’ont pas de taille fixe ; sinon la taille d’une équipe type (par exemple 6).',
    requires: 'Droit « Gérer les opérations » (réglages du COMMAND CENTER).',
  },
  {
    id: 'maxOpenSignups',
    label: 'Opérations avec inscriptions ouvertes en même temps',
    unit: 'opérations',
    what: 'Nombre maximal d’opérations dont les inscriptions peuvent être ouvertes simultanément.',
    why: 'Évite d’éparpiller le clan sur trop d’opérations à la fois et de remplir Discord d’annonces concurrentes.',
    effect:
      'Au-delà, ouvrir les inscriptions d’une nouvelle opération est refusé avec une explication ; il suffit d’en clôturer une. Les opérations déjà ouvertes ne sont pas touchées.',
    recommended: '8 (valeur par défaut) ; baissez-la si vos membres se dispersent, augmentez-la pour un grand clan.',
    requires: 'Droit « Gérer les opérations ».',
  },
  {
    id: 'recurrenceMaxCount',
    label: 'Répétitions maximales d’une série',
    unit: 'occurrences',
    what: 'Nombre maximal d’opérations créées d’un coup pour une opération qui se répète (chaque semaine, tous les 15 jours…).',
    why: 'Protège contre une série créée par erreur sur des mois entiers.',
    effect:
      'Chaque occurrence est une vraie opération indépendante : la limite plafonne seulement la création en une fois. Les séries existantes ne changent pas.',
    recommended: '12 (environ trois mois d’opérations hebdomadaires).',
    requires: 'Droit « Gérer les opérations ».',
  },
  {
    id: 'squadMaxMembers',
    label: 'Taille maximale d’une escouade',
    unit: 'membres',
    what: 'Nombre maximal de membres dans une escouade.',
    why: 'Garde des escouades à taille humaine, utiles pour répartir les rôles lors d’une opération.',
    effect:
      'Les escouades existantes plus grandes restent telles quelles ; on ne peut simplement plus en agrandir une au-delà de la limite. Une escouade ne donne jamais de droit sur le site ni de rôle Discord.',
    recommended: '12 (valeur par défaut).',
    requires: 'Droit « Gérer les opérations ».',
  },
];

/** Valide une saisie : retourne les valeurs propres ou le message d'erreur du premier champ invalide. */
export function validateCommandSettings(
  input: Partial<Record<keyof CommandSettingsValues, unknown>>,
): { ok: true; values: CommandSettingsValues } | { ok: false; field: keyof CommandSettingsValues; message: string } {
  const values: CommandSettingsValues = { ...COMMAND_SETTINGS_DEFAULTS, defaultReminderOffsets: [] };
  const offs = input.defaultReminderOffsets;
  if (offs !== undefined) {
    const allowed = REMINDER_CHOICES.map((c) => c.minutes) as number[];
    if (!Array.isArray(offs) || offs.length > 6 || offs.some((o) => typeof o !== 'number' || !allowed.includes(o)))
      return { ok: false, field: 'defaultReminderOffsets', message: 'Rappels : choisissez parmi les propositions de la liste.' };
    values.defaultReminderOffsets = [...new Set(offs as number[])].sort((a, b) => b - a);
  }
  for (const meta of COMMAND_SETTING_META) {
    const v = input[meta.id];
    const b = COMMAND_SETTINGS_BOUNDS[meta.id];
    if (meta.id === 'defaultCapacity' && (v === null || v === undefined || v === '')) {
      values.defaultCapacity = null;
      continue;
    }
    if (typeof v !== 'number' || !Number.isInteger(v) || v < b.min || v > b.max)
      return { ok: false, field: meta.id, message: `${meta.label} : entrez un nombre entier entre ${b.min} et ${b.max}.` };
    if (meta.id === 'defaultCapacity') values.defaultCapacity = v;
    else if (meta.id === 'maxOpenSignups') values.maxOpenSignups = v;
    else if (meta.id === 'recurrenceMaxCount') values.recurrenceMaxCount = v;
    else values.squadMaxMembers = v;
  }
  return { ok: true, values };
}
