import type { Db } from '@robrun/db';
import { OPEN_STATUSES } from './constants';
import { previewAllPurges, previewPurge, type PurgePreview } from './purge';
import { getPrivacySettings } from './settings';

const DAY = 24 * 3_600_000;
const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY);

export interface ErasureSimulation {
  subjectDiscordId: string;
  userExists: boolean;
  stillInGuild: boolean;
  /** Lignes qui seraient pseudonymisées (l'historique est conservé, sans nom ni identifiant). */
  rows: Record<string, number>;
  /** Lignes supprimées. */
  deleted: Record<string, number>;
  /** Occurrences des noms du membre dans le texte libre d'AUTRES personnes (nettoyage sur option, noms de 4 caractères ou plus). */
  mentions: Record<string, number>;
  publishedAnnouncementsToEdit: number;
  warnings: string[];
}

/** Simulation d'un effacement : LECTURE SEULE, aucune écriture. */
export async function simulateErasure(db: Db, discordId: string): Promise<ErasureSimulation> {
  const user = await db.user.findUnique({ where: { discordId } });
  const names = [user?.username, user?.globalName, user?.robPseudo]
    .filter((n): n is string => !!n && n.trim().length >= 4)
    .map((n) => n.trim());
  const contains = (field: string) => ({ OR: names.map((n) => ({ [field]: { contains: n, mode: 'insensitive' as const } })) });
  const [contribMember, contribBy, revs, treasury, treasuryRevs, announcements, audit, pending, tpending] = await Promise.all([
    db.contribution.count({ where: { memberDiscordId: discordId } }),
    db.contribution.count({ where: { recordedByDiscordId: discordId, NOT: { memberDiscordId: discordId } } }),
    db.contributionRevision.count({ where: { byDiscordId: discordId } }),
    db.treasuryEntry.count({ where: { recordedByDiscordId: discordId } }),
    db.treasuryEntryRevision.count({ where: { byDiscordId: discordId } }),
    db.announcement.findMany({
      where: { createdById: discordId },
      select: { id: true, discord: { select: { messageId: true, status: true } } },
    }),
    db.auditLog.count({ where: { OR: [{ actorDiscordId: discordId }, { targetId: discordId }] } }),
    db.discordPendingAction.count({ where: { OR: [{ actorDiscordId: discordId }, { targetDiscordId: discordId }] } }),
    db.discordTreasuryPending.count({ where: { actorDiscordId: discordId } }),
  ]);
  const sessions = user ? await db.session.count({ where: { userId: user.id } }) : 0;
  const [reminders, reminderOptOut, remindersQueuedByMe] = user
    ? await Promise.all([
        db.reminderDelivery.count({ where: { userId: user.id } }),
        db.reminderOptOut.count({ where: { userId: user.id } }),
        db.reminderDelivery.count({ where: { actorUserId: user.id } }),
      ])
    : [0, 0, 0];
  const assistantRows = user
    ? (await db.assistantConversation.count({ where: { userId: user.id } })) +
      (await db.assistantFeedback.count({ where: { userId: user.id } })) +
      (await db.assistantPreference.count({ where: { userId: user.id } })) +
      (await db.assistantDiscordMemory.count({ where: { userId: user.id } }))
    : 0;
  const academyRows = user
    ? (await db.academyProgress.count({ where: { userId: user.id } })) +
      (await db.academyFavorite.count({ where: { userId: user.id } })) +
      (await db.academyContribution.count({ where: { authorId: user.id, status: { not: 'ACCEPTED' } } }))
    : 0;
  const [dccTemplates, dccPublished] = await Promise.all([
    user ? db.discordCenterDraft.count({ where: { createdBy: user.id, kind: 'TEMPLATE' } }) : 0,
    user ? db.discordScheduledAnnouncement.count({ where: { actorUserId: user.id, status: 'PUBLISHED' } }) : 0,
  ]);
  const [dccCases, dccReports, dccAnnouncements, dccDrafts, dccPrefs] = await Promise.all([
    db.moderationCase.count({ where: { targetDiscordId: discordId } }),
    db.moderationReport.count({ where: { OR: [{ targetDiscordId: discordId }, ...(user ? [{ reporterUserId: user.id }] : [])] } }),
    user ? db.discordScheduledAnnouncement.count({ where: { actorUserId: user.id } }) : 0,
    user ? db.discordCenterDraft.count({ where: { createdBy: user.id } }) : 0,
    user ? db.discordCenterPref.count({ where: { userId: user.id } }) : 0,
  ]);
  const [smTickets, smApps, smOnboarding, smVoice] = await Promise.all([
    db.ticket.count({ where: { openerDiscordId: discordId } }),
    db.application.count({ where: { applicantDiscordId: discordId } }),
    db.onboardingProgress.count({ where: { discordId } }),
    db.tempVoiceChannel.count({ where: { ownerDiscordId: discordId } }),
  ]);
  const identityRows = user ? await db.identityProfile.count({ where: { userId: user.id } }) : 0;
  const mentions: Record<string, number> = {};
  if (names.length > 0) {
    const [a, b, c, d, e, f] = await Promise.all([
      db.contribution.count({
        where: { ...contains('comment'), NOT: { OR: [{ memberDiscordId: discordId }, { recordedByDiscordId: discordId }] } },
      }),
      db.treasuryEntry.count({ where: { ...contains('comment'), NOT: { recordedByDiscordId: discordId } } }),
      db.contributionRevision.count({ where: { OR: [contains('reason'), contains('previousComment'), contains('newComment')] } }),
      db.treasuryEntryRevision.count({ where: { OR: [contains('reason'), contains('previousComment'), contains('newComment')] } }),
      db.announcement.count({ where: { OR: [contains('title'), contains('content')], NOT: { createdById: discordId } } }),
      db.user.count({ where: { OR: [contains('bio')], NOT: { discordId } } }),
    ]);
    Object.assign(mentions, {
      'Contribution.comment': a,
      'TreasuryEntry.comment': b,
      'ContributionRevision (texte)': c,
      'TreasuryEntryRevision (texte)': d,
      'Announcement (titre/contenu)': e,
      'User.bio (autres membres, non modifié)': f,
    });
  }
  const live = announcements.filter((a) => a.discord?.messageId && a.discord.status !== 'DELETED').length;
  const warnings: string[] = [];
  if (user?.inGuild)
    warnings.push(
      "Le membre est toujours sur le serveur Discord : il sera ajouté à la liste d'exclusion (ses données ne seront pas recréées par la synchronisation) et ne pourra plus se connecter au site.",
    );
  if (contribMember + contribBy + revs + treasury + treasuryRevs > 0)
    warnings.push(
      "L'historique financier virtuel est conservé : montants, dates et totaux inchangés, identité remplacée par un pseudonyme aléatoire.",
    );
  if (Object.values(mentions).some((v) => v > 0))
    warnings.push('Des mentions du nom subsistent dans des textes d’autres personnes : activez le nettoyage des mentions ou vérifiez-les.');
  if (names.length < [user?.username, user?.globalName, user?.robPseudo].filter(Boolean).length)
    warnings.push('Les noms de moins de 4 caractères ne sont pas recherchés dans le texte libre.');
  if (dccTemplates > 0)
    warnings.push(
      `${dccTemplates} modèle(s) de message partagé(s) du centre Discord sont conservés SANS auteur : relisez-les et supprimez ceux qui contiennent des données personnelles avant l’effacement.`,
    );
  if (dccPublished > 0)
    warnings.push(
      `${dccPublished} annonce(s) programmée(s) déjà publiée(s) : le texte est effacé de la base, mais le message reste visible sur Discord tant qu’il n’est pas supprimé là-bas.`,
    );
  warnings.push(
    'Les messages Discord déjà publiés par le bot seront modifiés (auteur remplacé) ; les sauvegardes de la base ne sont pas modifiées.',
  );
  return {
    subjectDiscordId: discordId,
    userExists: user !== null,
    stillInGuild: user?.inGuild ?? false,
    rows: {
      'Contribution (concernant le membre)': contribMember,
      'Contribution (saisies par le membre)': contribBy,
      'ContributionRevision (auteur)': revs,
      'TreasuryEntry (auteur)': treasury,
      'TreasuryEntryRevision (auteur)': treasuryRevs,
      'Annonces (auteur)': announcements.length,
      'AuditLog (acteur ou cible)': audit,
      'Rappels privés mis en file par le membre (auteur retiré)': remindersQueuedByMe,
      'Centre Discord : sanctions et signalements visant le membre (identité et motif remplacés, historique conservé)':
        dccCases + dccReports,
      'SERVER MANAGER : tickets et candidatures du membre (identité, sujet et réponses effacés ; statut et dates conservés)':
        smTickets + smApps,
      'SERVER MANAGER : salons vocaux temporaires dont le membre est propriétaire (propriétaire effacé)': smVoice,
    },
    deleted: {
      Sessions: sessions,
      'Fiche membre': user ? 1 : 0,
      'Actions Discord en attente': pending + tpending,
      'Rappels privés reçus et refus de rappels': reminders + reminderOptOut,
      'Conversations, signalements et réglages de l’assistant': assistantRows,
      'Progression, favoris et propositions de l’académie': academyRows,
      'Identité (apparence, devise, préférences)': identityRows,
      'Centre Discord : annonces programmées, brouillons, favoris': dccAnnouncements + dccDrafts + dccPrefs,
      'SERVER MANAGER : progression d’intégration': smOnboarding,
    },
    mentions,
    publishedAnnouncementsToEdit: live,
    warnings,
  };
}

export interface RetentionStats {
  generatedAt: string;
  members: { total: number; inGuild: number; former: number; formerEligible: number };
  audit: {
    total: number;
    auth: number;
    withIp: number;
    ipOlderThanRetention: number;
    authOlderThanRetention: number;
    adminOlderThanRetention: number;
  };
  announcements: { archived: number; olderThanRetention: number };
  requests: { open: number; overdue: number; dueSoon: number; completed: number };
  exclusions: number;
  purgesEnabled: Record<string, boolean>;
}

/** Statistiques de conservation : ce que chaque purge toucherait si elle était activée (lecture seule). */
export async function getRetentionStats(db: Db, now: Date): Promise<RetentionStats> {
  const s = await getPrivacySettings(db);
  const former = { inGuild: false, discordId: { not: { startsWith: 'anon_' } } };
  const formerCut = ago(now, s.formerMemberRetentionDays);
  const [
    total,
    inGuild,
    formerN,
    eligible,
    aTotal,
    aAuth,
    withIp,
    ipOld,
    authOld,
    adminOld,
    annArch,
    annOld,
    open,
    overdue,
    soon,
    done,
    excl,
  ] = await Promise.all([
    db.user.count({ where: { discordId: { not: { startsWith: 'anon_' } } } }),
    db.user.count({ where: { inGuild: true } }),
    db.user.count({ where: former }),
    db.user.count({
      where: {
        ...former,
        OR: [
          { leftGuildAt: { lt: formerCut } },
          { leftGuildAt: null, rolesVerifiedAt: { lt: formerCut } },
          { leftGuildAt: null, rolesVerifiedAt: null, updatedAt: { lt: formerCut } },
        ],
      },
    }),
    db.auditLog.count(),
    db.auditLog.count({ where: { category: 'AUTH' } }),
    db.auditLog.count({ where: { ip: { not: null } } }),
    db.auditLog.count({ where: { ip: { not: null }, createdAt: { lt: ago(now, s.ipRetentionDays) } } }),
    db.auditLog.count({ where: { category: 'AUTH', createdAt: { lt: ago(now, s.authRetentionDays) } } }),
    previewPurge(db, 'audit').then((p) => p.count),
    db.announcement.count({ where: { archivedAt: { not: null } } }),
    db.announcement.count({
      where: {
        archivedAt: { lt: ago(now, s.announcementRetentionDays) },
        NOT: { discord: { is: { messageId: { not: null }, status: { not: 'DELETED' } } } },
      },
    }),
    db.privacyRequest.count({ where: { status: { in: [...OPEN_STATUSES] } } }),
    db.privacyRequest.count({ where: { status: { in: [...OPEN_STATUSES] }, dueAt: { lt: now } } }),
    db.privacyRequest.count({ where: { status: { in: [...OPEN_STATUSES] }, dueAt: { gte: now, lt: new Date(now.getTime() + 7 * DAY) } } }),
    db.privacyRequest.count({ where: { status: 'COMPLETED' } }),
    db.privacyExclusion.count(),
  ]);
  return {
    generatedAt: now.toISOString(),
    members: { total, inGuild, former: formerN, formerEligible: eligible },
    audit: {
      total: aTotal,
      auth: aAuth,
      withIp,
      ipOlderThanRetention: ipOld,
      authOlderThanRetention: authOld,
      adminOlderThanRetention: adminOld,
    },
    announcements: { archived: annArch, olderThanRetention: annOld },
    requests: { open, overdue, dueSoon: soon, completed: done },
    exclusions: excl,
    purgesEnabled: {
      ip: s.purgeIpEnabled,
      auth: s.purgeAuthEnabled,
      audit: s.purgeAuditEnabled,
      announcements: s.purgeAnnouncementsEnabled,
      former_members: s.anonymizeFormerEnabled,
    },
  };
}

export interface PrivacyLogDto {
  id: string;
  at: string;
  kind: string;
  requestId: string | null;
  details: unknown;
}

export async function listPrivacyLog(db: Db, take = 100): Promise<PrivacyLogDto[]> {
  const rows = await db.privacyLog.findMany({ orderBy: { at: 'desc' }, take: Math.min(Math.max(take, 1), 200) });
  return rows.map((r) => ({ id: r.id, at: r.at.toISOString(), kind: r.kind, requestId: r.requestId, details: r.details }));
}

/** La clé d'attestation est-elle provisionnée côté base ? (sans elle, aucune validation d'effacement ni confirmation de réglage). */
export async function isAttestationConfigured(db: Db): Promise<boolean> {
  const rows = await db.$queryRaw<{ ok: boolean }[]>`SELECT public."robrun_privacy_key_status"() AS ok`;
  return rows[0]?.ok === true;
}

export { previewAllPurges };
export type { PurgePreview };
