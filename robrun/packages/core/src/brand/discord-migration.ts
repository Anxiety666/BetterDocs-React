/**
 * Plan (LECTURE SEULE) de changement de serveur Discord. Liste où la base référence des rôles et des salons de
 * l'ancien serveur et ce qu'il faudrait refaire. Ne modifie jamais rien : la migration elle-même reste une opération
 * manuelle, documentée dans `docs/CHANGEMENT-SERVEUR-DISCORD.md`.
 */
export type DiscordRefKind = 'role' | 'channel';

export interface DiscordRefSpec {
  table: string;
  column: string;
  kind: DiscordRefKind;
  array?: boolean;
  /** Ce qu'il faut faire pour cette référence sur un nouveau serveur. */
  action: string;
}

/** Colonnes de la base qui portent un identifiant de rôle ou de salon (vérifié par un test contre le schéma Prisma). */
export const DISCORD_REF_SPECS: readonly DiscordRefSpec[] = [
  {
    table: 'DiscordRole',
    column: 'id',
    kind: 'role',
    action: 'Resynchronisés automatiquement par le bot depuis le nouveau serveur ; les anciens rôles disparaissent.',
  },
  { table: 'User', column: 'roleIds', kind: 'role', array: true, action: 'Cache recalculé par la synchronisation (rien à faire).' },
  {
    table: 'RolePermission',
    column: 'roleId',
    kind: 'role',
    action: 'Réaccorder les permissions aux nouveaux rôles depuis /admin/roles (jamais automatique).',
  },
  { table: 'AnnouncementRole', column: 'roleId', kind: 'role', action: 'Cibles d’annonces : à rechoisir.' },
  {
    table: 'AnnouncementDiscord',
    column: 'channelId',
    kind: 'channel',
    action: 'Messages déjà publiés sur l’ancien serveur : historique uniquement.',
  },
  { table: 'AnnouncementDiscord', column: 'mentionRoleId', kind: 'role', action: 'Rôle mentionné : à rechoisir.' },
  {
    table: 'AnnouncementDiscordSettings',
    column: 'channelId',
    kind: 'channel',
    action: 'Salon des annonces : à rechoisir dans la configuration.',
  },
  { table: 'ClanEventRole', column: 'roleId', kind: 'role', action: 'Rôles ciblés d’opérations : à rechoisir.' },
  {
    table: 'ClanEventDiscord',
    column: 'channelId',
    kind: 'channel',
    action: 'Messages d’opérations déjà publiés : historique uniquement.',
  },
  { table: 'ClanEventSettings', column: 'channelId', kind: 'channel', action: 'Salon des opérations : à rechoisir.' },
  {
    table: 'FinancialNotificationSettings',
    column: 'additionsChannelId',
    kind: 'channel',
    action: 'Salon réservé aux rôles autorisés : à rechoisir (contrôle d’audience refait).',
  },
  { table: 'FinancialNotificationSettings', column: 'withdrawalsChannelId', kind: 'channel', action: 'Idem.' },
  {
    table: 'ProgressionSettings',
    column: 'notifyChannelId',
    kind: 'channel',
    action: 'Salon des annonces de progression (désactivées par défaut) : à rechoisir.',
  },
  {
    table: 'AutomationConfig',
    column: 'channelId',
    kind: 'channel',
    action: 'Chaque automatisation : salon à rechoisir, activation à reconfirmer.',
  },
  { table: 'AutomationConfig', column: 'roleIds', kind: 'role', array: true, action: 'Rôles de l’automatisation : à rechoisir.' },
  { table: 'AutomationConfig', column: 'mentionRoleIds', kind: 'role', array: true, action: 'Rôles mentionnés : à rechoisir.' },
  {
    table: 'AutomationWaiver',
    column: 'channelId',
    kind: 'channel',
    action: 'Autorisation d’envoi complet liée au salon : à reconfirmer (elle tombe seule si le salon change).',
  },
  { table: 'ContributionGoal', column: 'roleId', kind: 'role', action: 'Objectif lié à un rôle : à rechoisir.' },
  { table: 'WipeDeparture', column: 'mentionRoleId', kind: 'role', action: 'Rôle notifié d’un départ planifié : à rechoisir.' },
  { table: 'WipeSettings', column: 'channelId', kind: 'channel', action: 'Salon du départ collectif : à rechoisir.' },
  {
    table: 'DiscordCenterSettings',
    column: 'blockedChannelIds',
    kind: 'channel',
    array: true,
    action: 'Salons exclus du centre Discord : à rechoisir dans les réglages.',
  },
  {
    table: 'DiscordCenterDraft',
    column: 'channelId',
    kind: 'channel',
    action: 'Brouillons liés à un salon de l’ancien serveur : à rouvrir.',
  },
  {
    table: 'DiscordCenterMessage',
    column: 'channelId',
    kind: 'channel',
    action: 'Journal d’envois sur l’ancien serveur : historique uniquement.',
  },
  {
    table: 'DiscordCenterEvent',
    column: 'channelId',
    kind: 'channel',
    action: 'Notifications temps réel de l’ancien serveur : purgées seules en quelques minutes, rien à faire.',
  },
  {
    table: 'DiscordScheduledAnnouncement',
    column: 'channelId',
    kind: 'channel',
    action: 'Annonces programmées non publiées : les annuler puis les reprogrammer vers le salon du nouveau serveur.',
  },
  {
    table: 'ModerationCase',
    column: 'channelId',
    kind: 'channel',
    action: 'Historique des sanctions : conservé tel quel (référence historique), rien à faire.',
  },
  {
    table: 'ModerationReport',
    column: 'channelId',
    kind: 'channel',
    action: 'Signalements internes : classer les signalements ouverts de l’ancien serveur, rien d’autre à faire.',
  },
  {
    table: 'ManagerSettings',
    column: 'protectedRoleIds',
    kind: 'role',
    array: true,
    action: 'Rôles protégés du SERVER MANAGER : à rechoisir dans les réglages du nouveau serveur.',
  },
  {
    table: 'ManagerSettings',
    column: 'protectedChannelIds',
    kind: 'channel',
    array: true,
    action: 'Salons protégés du SERVER MANAGER : à rechoisir dans les réglages du nouveau serveur.',
  },
  { table: 'WelcomeConfig', column: 'welcomeChannelId', kind: 'channel', action: 'Salon de bienvenue : à rechoisir.' },
  { table: 'WelcomeConfig', column: 'leaveChannelId', kind: 'channel', action: 'Salon des départs : à rechoisir.' },
  { table: 'WelcomeConfig', column: 'rulesChannelId', kind: 'channel', action: 'Salon du règlement : à rechoisir et à republier.' },
  { table: 'WelcomeConfig', column: 'rulesRoleId', kind: 'role', action: 'Rôle accordé à la validation du règlement : à rechoisir.' },
  {
    table: 'WelcomeConfig',
    column: 'selfRoleIds',
    kind: 'role',
    array: true,
    action: 'Rôles proposés aux recrues : à rechoisir (revérifiés à chaque clic).',
  },
  {
    table: 'TicketCategory',
    column: 'handlerRoleIds',
    kind: 'role',
    array: true,
    action: 'Rôles gestionnaires des catégories de tickets : à rechoisir.',
  },
  { table: 'TicketCategory', column: 'parentChannelId', kind: 'channel', action: 'Catégorie Discord des tickets : à rechoisir.' },
  { table: 'Ticket', column: 'channelId', kind: 'channel', action: 'Tickets de l’ancien serveur : historique uniquement, à clôturer.' },
  {
    table: 'RecruitmentConfig',
    column: 'notifyChannelId',
    kind: 'channel',
    action: 'Salon des notifications de recrutement : à rechoisir.',
  },
  { table: 'RecruitmentConfig', column: 'acceptRoleId', kind: 'role', action: 'Rôle accordé à l’acceptation : à rechoisir.' },
  { table: 'TempVoiceConfig', column: 'triggerChannelId', kind: 'channel', action: 'Salon vocal déclencheur : à rechoisir.' },
  { table: 'TempVoiceConfig', column: 'categoryId', kind: 'channel', action: 'Catégorie des vocaux temporaires : à rechoisir.' },
  {
    table: 'TempVoiceChannel',
    column: 'channelId',
    kind: 'channel',
    action: 'Vocaux temporaires de l’ancien serveur : supprimés seuls, rien à faire.',
  },
];

export interface DiscordMapping {
  roles: Record<string, string>;
  channels: Record<string, string>;
}

export interface RefCount {
  spec: DiscordRefSpec;
  /** identifiant → nombre d'occurrences */
  ids: Map<string, number>;
}

export interface MigrationPlanLine {
  table: string;
  column: string;
  kind: DiscordRefKind;
  distinctIds: number;
  occurrences: number;
  mapped: number;
  unmapped: string[];
  action: string;
}

export function buildMigrationPlan(counts: RefCount[], mapping: DiscordMapping): MigrationPlanLine[] {
  return counts.map(({ spec, ids }) => {
    const table = spec.kind === 'role' ? mapping.roles : mapping.channels;
    const unmapped: string[] = [];
    let mapped = 0;
    let occurrences = 0;
    for (const [id, n] of ids) {
      occurrences += n;
      if (Object.hasOwn(table, id)) mapped += 1;
      else unmapped.push(id);
    }
    return {
      table: spec.table,
      column: spec.column,
      kind: spec.kind,
      distinctIds: ids.size,
      occurrences,
      mapped,
      unmapped,
      action: spec.action,
    };
  });
}

export function parseMapping(raw: unknown): DiscordMapping {
  const o = (raw ?? {}) as { roles?: unknown; channels?: unknown };
  const clean = (v: unknown): Record<string, string> => {
    const out: Record<string, string> = {};
    if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) {
        if (/^\d{17,20}$/.test(k) && typeof val === 'string' && /^\d{17,20}$/.test(val)) out[k] = val;
        else
          throw new Error(
            `Correspondance invalide : « ${k} » → « ${String(val)} » (identifiants numériques de 17 à 20 chiffres attendus).`,
          );
      }
    }
    return out;
  };
  return { roles: clean(o.roles), channels: clean(o.channels) };
}
