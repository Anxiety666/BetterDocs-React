import type { Db } from '@robrun/db';

export const EXPORT_FORMAT = 'robrun-export-v1';

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/**
 * Export des données personnelles d'UN membre (portabilité et accès), au format JSON structuré. L'identité vient de l'appelant
 * (session ou demande instruite) : aucun identifiant arbitraire n'est accepté ici. Les données d'AUTRES personnes sont exclues :
 * les auteurs ou bénéficiaires tiers apparaissent sous forme générique (« autre membre »). Les montants sont des CHAÎNES (aucune
 * conversion numérique : intégrité des montants).
 */
export async function exportMemberData(db: Db, discordId: string, now: Date) {
  const [user, sessions, mine, recordedByMe, revisions, treasury, announcements, events, participations, audit, requests, pending] =
    await Promise.all([
      db.user.findUnique({ where: { discordId } }),
      db.session.findMany({
        where: { user: { discordId } },
        select: { createdAt: true, lastSeenAt: true, expiresAt: true, userAgent: true },
        orderBy: { createdAt: 'desc' },
      }),
      db.contribution.findMany({ where: { memberDiscordId: discordId }, orderBy: { contributedAt: 'desc' } }),
      db.contribution.findMany({
        where: { recordedByDiscordId: discordId, NOT: { memberDiscordId: discordId } },
        orderBy: { recordedAt: 'desc' },
      }),
      db.contributionRevision.findMany({ where: { contribution: { memberDiscordId: discordId } }, orderBy: { at: 'asc' } }),
      db.treasuryEntry.findMany({ where: { recordedByDiscordId: discordId }, orderBy: { recordedAt: 'desc' } }),
      db.announcement.findMany({
        where: { createdById: discordId },
        select: { id: true, title: true, content: true, importance: true, publishAt: true, createdAt: true, archivedAt: true },
      }),
      db.clanEvent.findMany({
        where: { OR: [{ organizerId: discordId }, { createdById: discordId }] },
        select: { id: true, title: true, startsAt: true, status: true, organizerId: true, createdById: true },
        orderBy: { startsAt: 'desc' },
      }),
      db.clanEventParticipation.findMany({
        where: { memberDiscordId: discordId },
        select: {
          response: true,
          attendance: true,
          respondedAt: true,
          event: { select: { id: true, title: true, startsAt: true, status: true } },
        },
        orderBy: { respondedAt: 'desc' },
      }),
      db.auditLog.findMany({
        where: { OR: [{ actorDiscordId: discordId }, { targetId: discordId }] },
        orderBy: { createdAt: 'desc' },
        take: 5000,
        select: { createdAt: true, category: true, action: true, targetType: true, ip: true, actorDiscordId: true },
      }),
      db.privacyRequest.findMany({ where: { subjectDiscordId: discordId }, orderBy: { receivedAt: 'desc' } }),
      db.discordPendingAction.findMany({
        where: { actorDiscordId: discordId },
        select: { kind: true, amount: true, status: true, createdAt: true },
      }),
    ]);
  const [reminders, optOut] = user
    ? await Promise.all([
        db.reminderDelivery.findMany({
          where: { userId: user.id },
          select: { kind: true, status: true, errorCode: true, createdAt: true, sentAt: true },
          orderBy: { createdAt: 'desc' },
        }),
        db.reminderOptOut.findUnique({ where: { userId: user.id }, select: { createdAt: true } }),
      ])
    : [[], null];
  const [assistantPref, assistantConvs, assistantFeedback] = user
    ? await Promise.all([
        db.assistantPreference.findUnique({
          where: { userId: user.id },
          select: { saveHistory: true, memoryOn: true, memory: true, aiPrefs: true, discordSync: true },
        }),
        db.assistantConversation.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: 'asc' },
          select: {
            title: true,
            createdAt: true,
            messages: { orderBy: { createdAt: 'asc' }, select: { role: true, text: true, createdAt: true } },
          },
        }),
        db.assistantFeedback.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: 'asc' },
          select: { question: true, reason: true, comment: true, status: true, createdAt: true },
        }),
      ])
    : [null, [], []];
  const [academyProgress, academyFavorites, academyContribs] = user
    ? await Promise.all([
        db.academyProgress.findMany({
          where: { userId: user.id },
          orderBy: { completedAt: 'asc' },
          select: { moduleSlug: true, bestScore: true, bestMax: true, completedAt: true },
        }),
        db.academyFavorite.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: 'asc' },
          select: { kind: true, ref: true, createdAt: true },
        }),
        db.academyContribution.findMany({
          where: { authorId: user.id },
          orderBy: { createdAt: 'asc' },
          select: { kind: true, targetSlug: true, text: true, status: true, createdAt: true },
        }),
      ])
    : [[], [], []];
  const identityRow = user
    ? await db.identityProfile.findUnique({
        where: { userId: user.id },
        select: { bannerKey: true, frameKey: true, accentKey: true, bio: true, prefs: true, updatedAt: true },
      })
    : null;
  // DISCORD CONTROL CENTER (13.7.4) : ce que le membre a écrit lui-même (annonces, brouillons, favoris) et les sanctions ou signalements
  // qui le VISENT ; jamais l'identité des modérateurs ni le contenu des conversations (rien n'est copié).
  // SERVER MANAGER (13.7.5) : tickets ouverts, candidatures et intégration du membre ; jamais les notes internes ni les messages.
  const [smTickets, smApplications, smOnboarding, smVoice] = await Promise.all([
    db.ticket.findMany({
      where: { openerDiscordId: discordId },
      orderBy: { createdAt: 'asc' },
      select: {
        number: true,
        subject: true,
        answers: true,
        status: true,
        priority: true,
        createdAt: true,
        closedAt: true,
        category: { select: { label: true } },
      },
    }),
    db.application.findMany({
      where: { applicantDiscordId: discordId },
      orderBy: { createdAt: 'asc' },
      select: {
        number: true,
        answers: true,
        status: true,
        publicReason: true,
        createdAt: true,
        decidedAt: true,
        _count: { select: { notes: true } },
      },
    }),
    db.onboardingProgress.findUnique({
      where: { discordId },
      select: { joinedAt: true, stepsDone: true, rulesAcceptedAt: true, completedAt: true },
    }),
    db.tempVoiceChannel.count({ where: { ownerDiscordId: discordId } }),
  ]);
  const [dccAnnouncements, dccDrafts, dccPref, dccMessages, dccCasesAbout, dccReportsAbout, dccReportsBy] = user
    ? await Promise.all([
        db.discordScheduledAnnouncement.findMany({
          where: { actorUserId: user.id },
          orderBy: { createdAt: 'asc' },
          select: { title: true, compose: true, poll: true, scheduledFor: true, status: true, publishedAt: true },
        }),
        db.discordCenterDraft.findMany({
          where: { createdBy: user.id },
          select: { kind: true, name: true, payload: true, updatedAt: true },
        }),
        db.discordCenterPref.findUnique({ where: { userId: user.id }, select: { favorites: true, lastRead: true, updatedAt: true } }),
        db.discordCenterMessage.findMany({
          where: { actorUserId: user.id },
          orderBy: { createdAt: 'asc' },
          select: { action: true, status: true, channelId: true, createdAt: true },
        }),
        db.moderationCase.findMany({
          where: { targetDiscordId: discordId },
          orderBy: { createdAt: 'asc' },
          select: { action: true, status: true, reason: true, expiresAt: true, createdAt: true },
        }),
        db.moderationReport.findMany({
          where: { targetDiscordId: discordId },
          orderBy: { createdAt: 'asc' },
          select: { status: true, createdAt: true },
        }),
        db.moderationReport.findMany({
          where: { reporterUserId: user.id },
          orderBy: { createdAt: 'asc' },
          select: { note: true, status: true, createdAt: true },
        }),
      ])
    : [[], [], null, [], [], [], []];
  // COMMAND CENTER (13.4) : données déclarées ou rattachées au membre lui-même ; jamais les données des autres membres.
  const [cmdPref, cmdAvail, cmdGear, cmdSquads, cmdMissions, cmdRoster, cmdTicks] = user
    ? await Promise.all([
        db.memberPreference.findUnique({ where: { userId: user.id }, select: { activityKinds: true, specialties: true, listed: true } }),
        db.memberAvailability.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: 'asc' },
          select: { kind: true, weekday: true, startMinute: true, endMinute: true, startsAt: true, endsAt: true, note: true },
        }),
        db.memberGear.findMany({ where: { userId: user.id }, select: { assetId: true, quantity: true, updatedAt: true } }),
        db.squadMember.findMany({
          where: { userId: user.id },
          select: { function: true, joinedAt: true, squad: { select: { name: true, kind: true } } },
        }),
        db.mission.findMany({ where: { assigneeUserId: user.id }, select: { title: true, status: true, priority: true, dueAt: true } }),
        db.operationRosterEntry.findMany({
          where: { userId: user.id },
          select: { slot: true, addedAt: true, plan: { select: { event: { select: { title: true, startsAt: true } } } } },
        }),
        db.operationChecklistTick.findMany({ where: { userId: user.id }, select: { doneAt: true } }),
      ])
    : [null, [], [], [], [], [], []];
  return {
    format: EXPORT_FORMAT,
    generatedAt: now.toISOString(),
    note: 'Export de vos données personnelles. Les ressources virtuelles du clan ne représentent aucune monnaie réelle. Les données d’autres membres ne sont pas incluses.',
    profile: user && {
      discordId: user.discordId,
      username: user.username,
      globalName: user.globalName,
      avatarHash: user.avatar,
      inGuild: user.inGuild,
      roleIds: user.roleIds,
      joinedGuildAt: iso(user.joinedGuildAt),
      leftGuildAt: iso(user.leftGuildAt),
      firstLoginAt: iso(user.firstLoginAt),
      lastLoginAt: iso(user.lastLoginAt),
      robPseudo: user.robPseudo,
      bio: user.bio,
      createdAt: iso(user.createdAt),
      updatedAt: iso(user.updatedAt),
    },
    sessions: sessions.map((s) => ({
      createdAt: iso(s.createdAt),
      lastSeenAt: iso(s.lastSeenAt),
      expiresAt: iso(s.expiresAt),
      userAgent: s.userAgent,
    })),
    virtualResources: {
      entriesAboutMe: mine.map((c) => ({
        id: c.id,
        kind: c.kind,
        amount: c.amount.toString(),
        originalAmount: c.originalAmount.toString(),
        date: iso(c.contributedAt),
        comment: c.comment,
        status: c.status,
        recordedAt: iso(c.recordedAt),
        recordedBy: c.recordedByDiscordId === discordId ? 'moi' : 'autre membre',
        lastModifiedAt: iso(c.lastModifiedAt),
      })),
      revisions: revisions.map((r) => ({
        contributionId: r.contributionId,
        version: r.version,
        kind: r.kind,
        previousAmount: r.previousAmount.toString(),
        newAmount: r.newAmount?.toString() ?? null,
        reason: r.reason,
        by: r.byDiscordId === discordId ? 'moi' : 'autre membre',
        at: iso(r.at),
      })),
      entriesIRecordedForOthers: recordedByMe.map((c) => ({
        id: c.id,
        kind: c.kind,
        amount: c.amount.toString(),
        date: iso(c.contributedAt),
        comment: c.comment,
        status: c.status,
        beneficiary: 'autre membre',
      })),
      treasuryEntriesIRecorded: treasury.map((e) => ({
        id: e.id,
        kind: e.kind,
        direction: e.direction,
        amount: e.amount.toString(),
        date: iso(e.occurredAt),
        comment: e.comment,
        status: e.status,
        source: e.source,
      })),
    },
    announcementsIAuthored: announcements.map((a) => ({
      ...a,
      publishAt: iso(a.publishAt),
      createdAt: iso(a.createdAt),
      archivedAt: iso(a.archivedAt),
    })),
    clanOperations: {
      organizedOrCreatedByMe: events.map((e) => ({
        id: e.id,
        title: e.title,
        startsAt: iso(e.startsAt),
        status: e.status,
        organizer: e.organizerId === discordId,
        creator: e.createdById === discordId,
      })),
      myResponses: participations.map((p) => ({
        eventId: p.event.id,
        title: p.event.title,
        startsAt: iso(p.event.startsAt),
        eventStatus: p.event.status,
        response: p.response,
        attendance: p.attendance,
        respondedAt: iso(p.respondedAt),
      })),
    },
    securityJournal: audit.map((a) => ({
      at: iso(a.createdAt),
      category: a.category,
      action: a.action,
      targetType: a.targetType,
      role: a.actorDiscordId === discordId ? 'acteur' : 'concerné',
      ip: a.actorDiscordId === discordId ? a.ip : null,
    })),
    privateReminders: {
      optedOutAt: iso(optOut?.createdAt),
      received: reminders.map((r) => ({
        kind: r.kind,
        status: r.status,
        reason: r.errorCode,
        queuedAt: iso(r.createdAt),
        sentAt: iso(r.sentAt),
      })),
    },
    assistant: {
      saveHistory: assistantPref?.saveHistory ?? true,
      memoire: {
        activee: assistantPref?.memoryOn ?? true,
        preferences: assistantPref?.memory ?? {},
        envoiAuModele: assistantPref?.aiPrefs ?? false,
        continuiteDiscord: assistantPref?.discordSync ?? false,
      },
      conversations: assistantConvs.map((c) => ({
        title: c.title,
        createdAt: iso(c.createdAt),
        messages: c.messages.map((m) => ({ role: m.role, text: m.text, at: iso(m.createdAt) })),
      })),
      reportedAnswers: assistantFeedback.map((f) => ({
        question: f.question,
        reason: f.reason,
        comment: f.comment,
        status: f.status,
        at: iso(f.createdAt),
      })),
    },
    identity: identityRow
      ? {
          banner: identityRow.bannerKey,
          frame: identityRow.frameKey,
          accent: identityRow.accentKey,
          tagline: identityRow.bio,
          preferences: identityRow.prefs,
          updatedAt: iso(identityRow.updatedAt),
        }
      : null,
    academy: {
      progress: academyProgress.map((a) => ({ module: a.moduleSlug, bestScore: a.bestScore, outOf: a.bestMax, at: iso(a.completedAt) })),
      favorites: academyFavorites.map((f) => ({ kind: f.kind, ref: f.ref, at: iso(f.createdAt) })),
      contributions: academyContribs.map((c) => ({
        kind: c.kind,
        target: c.targetSlug,
        text: c.text,
        status: c.status,
        at: iso(c.createdAt),
      })),
    },
    discordServerManager: {
      tickets: smTickets.map((t) => ({
        number: t.number,
        category: t.category.label,
        subject: t.subject,
        answers: t.answers,
        status: t.status,
        priority: t.priority,
        openedAt: iso(t.createdAt),
        closedAt: iso(t.closedAt),
      })),
      applications: smApplications.map((a) => ({
        number: a.number,
        answers: a.answers,
        status: a.status,
        publicReason: a.publicReason,
        sentAt: iso(a.createdAt),
        decidedAt: iso(a.decidedAt),
        internalNotes: a._count.notes > 0 ? `${a._count.notes} note(s) interne(s) du recrutement : à demander à un responsable` : 'aucune',
      })),
      onboarding: smOnboarding
        ? {
            joinedAt: iso(smOnboarding.joinedAt),
            stepsDone: smOnboarding.stepsDone,
            rulesAcceptedAt: iso(smOnboarding.rulesAcceptedAt),
            completedAt: iso(smOnboarding.completedAt),
          }
        : null,
      temporaryVoiceChannelsOwned: smVoice,
    },
    discordControlCenter: {
      scheduledAnnouncements: dccAnnouncements.map((a) => ({
        title: a.title,
        compose: a.compose,
        poll: a.poll,
        scheduledFor: iso(a.scheduledFor),
        status: a.status,
        publishedAt: iso(a.publishedAt),
      })),
      draftsAndTemplates: dccDrafts.map((d) => ({ kind: d.kind, name: d.name, payload: d.payload, at: iso(d.updatedAt) })),
      favoritesAndReadMarkers: dccPref ? { favorites: dccPref.favorites, lastRead: dccPref.lastRead, at: iso(dccPref.updatedAt) } : null,
      sendLog: dccMessages.map((m) => ({ action: m.action, status: m.status, channelId: m.channelId, at: iso(m.createdAt) })),
      moderationConcerningYou: dccCasesAbout.map((c) => ({
        action: c.action,
        status: c.status,
        reason: c.reason,
        expiresAt: iso(c.expiresAt),
        at: iso(c.createdAt),
      })),
      reportsConcerningYou: dccReportsAbout.map((r) => ({ status: r.status, at: iso(r.createdAt) })),
      reportsYouMade: dccReportsBy.map((r) => ({ note: r.note, status: r.status, at: iso(r.createdAt) })),
    },
    commandCenter: {
      preferences: cmdPref ? { activityKinds: cmdPref.activityKinds, specialties: cmdPref.specialties, listed: cmdPref.listed } : null,
      declaredAvailabilities: cmdAvail.map((a) => ({
        kind: a.kind,
        weekday: a.weekday,
        startMinute: a.startMinute,
        endMinute: a.endMinute,
        startsAt: iso(a.startsAt),
        endsAt: iso(a.endsAt),
        note: a.note,
      })),
      declaredGear: cmdGear.map((g) => ({ assetId: g.assetId, quantity: g.quantity, at: iso(g.updatedAt) })),
      squads: cmdSquads.map((m) => ({ squad: m.squad.name, kind: m.squad.kind, function: m.function, joinedAt: iso(m.joinedAt) })),
      assignedMissions: cmdMissions.map((m) => ({ title: m.title, status: m.status, priority: m.priority, dueAt: iso(m.dueAt) })),
      retainedForOperations: cmdRoster.map((r) => ({
        operation: r.plan.event.title,
        startsAt: iso(r.plan.event.startsAt),
        slot: r.slot,
        at: iso(r.addedAt),
      })),
      personalChecklistTicks: cmdTicks.length,
    },
    pendingDiscordActions: pending.map((p) => ({
      kind: p.kind,
      amount: p.amount.toString(),
      status: p.status,
      createdAt: iso(p.createdAt),
    })),
    privacyRequests: requests.map((r) => ({
      id: r.id,
      type: r.type,
      status: r.status,
      message: r.message,
      receivedAt: iso(r.receivedAt),
      dueAt: iso(r.dueAt),
      resolvedAt: iso(r.resolvedAt),
      resolutionNote: r.resolutionNote,
    })),
  };
}
