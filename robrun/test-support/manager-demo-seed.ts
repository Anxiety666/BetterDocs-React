/**
 * OUTIL DE TEST UNIQUEMENT — données FICTIVES du SERVER MANAGER (13.7.5) pour la démonstration avec le faux Discord
 * (E2E_SEED_DEMO=1) : catégories et tickets, candidatures, accueil, vocal temporaire, statistiques, une sauvegarde.
 * Aucune donnée réelle ; rien n'est envoyé à un vrai Discord ; l'interrupteur d'écriture reste FERMÉ (le site l'explique).
 */
import type { getPrisma } from '@robrun/db';

type Prisma = ReturnType<typeof getPrisma>;

export async function seedManagerDemo(
  prisma: Prisma,
  p: { handlerRoleId: string; textChannelId: string; voiceChannelId: string; categoryId: string },
) {
  const ago = (min: number) => new Date(Date.now() - min * 60_000);
  const mk = (k: string, label: string, kind: string, confidential: boolean, position: number, description: string) =>
    prisma.ticketCategory.upsert({
      where: { key: k },
      update: {},
      create: {
        key: k,
        label,
        kind,
        description,
        confidential,
        position,
        handlerRoleIds: [p.handlerRoleId],
        parentChannelId: p.categoryId,
        questions: [{ id: 'detail', label: 'Décrivez votre demande', required: true, maxLength: 400 }],
      },
    });
  const support = await mk('assistance', 'Assistance', 'SUPPORT', false, 0, 'Une question sur le serveur ou le site.');
  const signal = await mk('signalement', 'Signalement', 'REPORT', true, 1, 'Un comportement à signaler (confidentiel).');
  const admin = await mk('administratif', 'Administratif', 'ADMIN', true, 2, 'Une démarche auprès de l’équipe.');
  const rows: [string, string, string, string, number, string | null][] = [
    [support.id, '810000000000009001', 'Je ne vois pas le salon des opérations', 'OPEN', 20, null],
    [support.id, '810000000000009002', 'Comment obtenir le rôle Recrue ?', 'IN_PROGRESS', 95, null],
    [support.id, '810000000000009003', 'Erreur au moment de lier mon profil', 'WAITING', 300, null],
    [signal.id, '810000000000009004', 'Message déplacé dans le général', 'OPEN', 45, null],
    [admin.id, '810000000000009005', 'Changement de pseudo sur le site', 'CLOSED', 1500, 'Pseudo mis à jour.'],
  ];
  let n = 0;
  for (const [categoryId, opener, subject, status, minutes, closeReason] of rows) {
    n += 1;
    await prisma.ticket.create({
      data: {
        categoryId,
        openerDiscordId: opener,
        subject,
        status,
        answers: [{ id: 'detail', answer: 'Texte fictif de démonstration.' }],
        createdAt: ago(minutes),
        closedAt: status === 'CLOSED' ? ago(minutes - 30) : null,
        closeReason,
        channelId: `83000000000009${String(n).padStart(4, '0')}`,
        events: { create: [{ kind: 'OPENED', actorDiscordId: opener, createdAt: ago(minutes) }] },
      },
    });
  }
  await prisma.recruitmentConfig.upsert({
    where: { id: 'recruitment' },
    update: {},
    create: {
      id: 'recruitment',
      enabled: true,
      questions: [
        { id: 'motivation', label: 'Pourquoi rejoindre le clan ?', required: true, maxLength: 400 },
        { id: 'dispo', label: 'Vos disponibilités', required: false, maxLength: 200 },
      ],
      notifyChannelId: p.textChannelId,
      acceptedTemplate: 'Bienvenue {membre} !',
      refusedTemplate: '',
    },
  });
  const apps: [string, string, string][] = [
    ['810000000000009101', 'NEW', 'Joueur régulier, je cherche un clan organisé.'],
    ['810000000000009102', 'HOLD', 'Disponible le soir, expérience en équipe.'],
    ['810000000000009103', 'ACCEPTED', 'Ancien membre revenu après une pause.'],
    ['810000000000009104', 'REFUSED', 'Texte trop court.'],
  ];
  for (const [id, status, text] of apps)
    await prisma.application.create({
      data: {
        applicantDiscordId: id,
        status,
        answers: [
          { id: 'motivation', answer: text },
          { id: 'dispo', answer: 'Soirs de semaine' },
        ],
        publicReason: status === 'REFUSED' ? 'Merci de détailler davantage votre motivation.' : null,
        createdAt: ago(status === 'NEW' ? 60 : 4000),
      },
    });
  await prisma.welcomeConfig.upsert({
    where: { id: 'welcome' },
    update: {},
    create: {
      id: 'welcome',
      enabled: true,
      welcomeChannelId: p.textChannelId,
      welcomeMessage: {
        title: 'Bienvenue {membre}',
        description: 'Nous sommes {nombre} sur {serveur}.',
        color: 0x3fa7a0,
        footer: '',
        banner: null,
      },
      rulesChannelId: p.textChannelId,
      rulesText: 'Respect, pas de coordonnées en clair, pas de publicité.',
      steps: [
        { id: 'presentation', title: 'Présentez-vous', text: 'Dites bonjour dans le salon d’accueil.' },
        { id: 'profil', title: 'Liez votre profil', text: 'Connectez-vous au site avec Discord.' },
      ],
    },
  });
  await prisma.tempVoiceConfig.upsert({
    where: { id: 'voice' },
    update: {},
    create: {
      id: 'voice',
      enabled: true,
      triggerChannelId: p.voiceChannelId,
      categoryId: p.categoryId,
      nameTemplate: 'Salon de {pseudo}',
      defaultLimit: 0,
      maxLimit: 12,
      deleteWhenEmpty: true,
      emptyDelaySec: 60,
    },
  });
  for (let d = 0; d < 14; d++) {
    const day = new Date(Date.now() - d * 86_400_000);
    day.setUTCHours(0, 0, 0, 0);
    const base = [3, 1, 4, 2, 5, 3, 6, 2, 1, 4, 3, 5, 2, 4][d]!;
    for (const [metric, scopeId, v] of [
      ['join', 'guild', base],
      ['leave', 'guild', Math.max(0, base - 2)],
      ['messages', 'guild', base * 14],
      ['messages', p.textChannelId, base * 14],
      ['voice_minutes', 'guild', base * 22],
      ['voice_minutes', p.voiceChannelId, base * 22],
      ['tickets_opened', 'guild', base % 3],
      ['tickets_closed', 'guild', Math.max(0, (base % 3) - 1)],
      ['members', 'guild', 40 + (13 - d) * 2],
    ] as const)
      await prisma.communityStatDaily.upsert({
        where: { day_metric_scopeId: { day, metric, scopeId } },
        update: {},
        create: { day, metric, scopeId, value: v },
      });
  }
}
