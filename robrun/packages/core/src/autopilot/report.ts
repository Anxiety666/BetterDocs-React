import { AUTOMATIONS } from '../automation/constants';
import { listAutomationConfigs } from '../automation/config';
import { superviseAutomations } from '../automation/smart-ops';
import type { CenterDeps } from '../discord-center/context';
import { slotOfAutomation } from './blueprint';
import { detectAutopilotIssues, getAutopilotSettings, listFindings, type AutopilotIssue, type AutopilotIssueCode } from './service';
import { waveOfAutomation } from './waves';

/**
 * Rapport de fonctionnement après installation (lecture seule) : premières publications, erreurs, permissions, corrections autonomes.
 * Aucune donnée de membre, aucun contenu de message, aucun secret : clés d'automatisation, codes d'erreur stables, compteurs.
 */
export type ReportVerdict = 'ok' | 'attention' | 'probleme';

export interface ReportAutomationRow {
  key: string;
  label: string;
  wave: string | null;
  /** Première publication réussie dans la période. */
  firstSentAt: string | null;
  sent: number;
  failed: number;
  skipped: number;
  /** Dernière erreur (code stable) sans publication réussie ensuite. */
  openError: string | null;
  /** Prochaine exécution prévue, si connue. */
  nextAt: string | null;
  autoStopped: boolean;
  state: 'published' | 'waiting' | 'failing' | 'stopped';
}

export interface OperationsReport {
  generatedAt: string;
  periodDays: number;
  verdict: ReportVerdict;
  headline: string;
  active: number;
  published: number;
  waiting: number;
  failing: number;
  automations: ReportAutomationRow[];
  errors: { key: string; code: string; count: number }[];
  permissions: { code: AutopilotIssueCode; severity: AutopilotIssue['severity']; automationKey: string | null; message: string }[];
  other: { code: AutopilotIssueCode; severity: AutopilotIssue['severity']; automationKey: string | null; message: string }[];
  autonomy: {
    level: string;
    emergencyStop: boolean;
    suspended: boolean;
    watching: boolean;
    lastWatchAt: string | null;
    corrections: { at: string; kind: string; automationKey: string | null; summary: string }[];
    correctionsCount: number;
    openFindings: number;
  };
  /** Ce qu'il faut faire ensuite, dans l'ordre. */
  nextSteps: string[];
}

const PERMISSION_CODES: ReadonlySet<AutopilotIssueCode> = new Set<AutopilotIssueCode>([
  'bot_cannot_post',
  'audience_not_allowed',
  'roles_required_missing',
  'channel_missing',
  'slot_channel_gone',
  'discord_unreachable',
]);

export async function getOperationsReport(
  deps: Pick<CenterDeps, 'prisma' | 'discord' | 'guildId' | 'now'>,
  options: { days?: number } = {},
): Promise<OperationsReport> {
  const now = deps.now();
  const days = Math.min(Math.max(Math.trunc(options.days ?? 7), 1), 30);
  const since = new Date(now.getTime() - days * 24 * 3600_000);

  const [configs, supervision, runs, detection, settings, decisions, findings] = await Promise.all([
    listAutomationConfigs(deps.prisma),
    superviseAutomations(deps.prisma, now),
    deps.prisma.automationRun.findMany({
      where: { createdAt: { gte: since }, kind: { in: ['SCHEDULED', 'MANUAL'] } },
      select: { automationKey: true, kind: true, status: true, lastError: true, sentAt: true, scheduledFor: true },
      orderBy: { scheduledFor: 'asc' },
      take: 5000,
    }),
    detectAutopilotIssues(deps),
    getAutopilotSettings(deps.prisma),
    deps.prisma.autopilotDecision.findMany({ where: { auto: true, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 50 }),
    listFindings(deps.prisma),
  ]);

  const enabled = new Set(configs.filter((c) => c.enabled).map((c) => c.key));
  const supByKey = new Map(supervision.map((s) => [s.key, s]));
  const runsByKey = new Map<string, typeof runs>();
  for (const r of runs) runsByKey.set(r.automationKey, [...(runsByKey.get(r.automationKey) ?? []), r]);

  const rows: ReportAutomationRow[] = [];
  for (const def of AUTOMATIONS) {
    if (!enabled.has(def.key)) continue;
    const mine = runsByKey.get(def.key) ?? [];
    const sent = mine.filter((r) => r.status === 'SENT');
    const failed = mine.filter((r) => r.status === 'FAILED');
    const skipped = mine.filter((r) => r.status === 'SKIPPED');
    const lastSettled = [...mine].reverse().find((r) => r.status === 'SENT' || r.status === 'FAILED');
    const openError = lastSettled?.status === 'FAILED' ? (lastSettled.lastError ?? 'erreur_inconnue') : null;
    const sup = supByKey.get(def.key);
    const stopped = sup?.autoStop !== null && sup?.autoStop !== undefined;
    rows.push({
      key: def.key,
      label: def.label,
      wave: waveOfAutomation(def.key),
      firstSentAt: sent[0]?.sentAt?.toISOString() ?? null,
      sent: sent.length,
      failed: failed.length,
      skipped: skipped.length,
      openError,
      nextAt: sup?.next?.at ?? null,
      autoStopped: stopped,
      state: stopped ? 'stopped' : openError ? 'failing' : sent.length > 0 ? 'published' : 'waiting',
    });
  }

  const errors = new Map<string, { key: string; code: string; count: number }>();
  for (const r of runs) {
    if (r.status !== 'FAILED') continue;
    const code = r.lastError ?? 'erreur_inconnue';
    const k = `${r.automationKey}:${code}`;
    const cur = errors.get(k);
    if (cur) cur.count += 1;
    else errors.set(k, { key: r.automationKey, code, count: 1 });
  }

  const issues = detection.issues;
  const permissions = issues
    .filter((i) => PERMISSION_CODES.has(i.code))
    .map(({ code, severity, automationKey, message }) => ({ code, severity, automationKey, message }));
  const other = issues
    .filter((i) => !PERMISSION_CODES.has(i.code))
    .map(({ code, severity, automationKey, message }) => ({ code, severity, automationKey, message }));

  const published = rows.filter((r) => r.state === 'published').length;
  const waiting = rows.filter((r) => r.state === 'waiting').length;
  const failing = rows.filter((r) => r.state === 'failing' || r.state === 'stopped').length;
  const critical = issues.some((i) => i.severity === 'critical');

  const verdict: ReportVerdict =
    critical || failing > 0
      ? 'probleme'
      : issues.some((i) => i.severity === 'warning') || (rows.length > 0 && published === 0)
        ? 'attention'
        : 'ok';

  const nextSteps: string[] = [];
  if (rows.length === 0) nextSteps.push('Aucune automatisation n’est active : activez une première vague (étape 6 du parcours).');
  if (detection.channelCount === null) nextSteps.push('Discord est injoignable : vérifiez le bot (Administration → Santé) avant tout.');
  if (permissions.length > 0)
    nextSteps.push('Corrigez les permissions listées (droits du bot sur le salon, salon réservé) : le rapport se met à jour tout seul.');
  if (failing > 0)
    nextSteps.push(
      'Ouvrez les automatisations en échec, lisez le code d’erreur puis relancez-les une à une (rien ne se relance tout seul).',
    );
  if (rows.length > 0 && published === 0 && failing === 0)
    nextSteps.push(
      'Aucune publication encore : normal juste après l’activation ; attendez la prochaine échéance ou utilisez « Exécuter maintenant » sur une carte.',
    );
  if (!settings.watchEnabled)
    nextSteps.push('Activez la surveillance permanente pour que les problèmes soient détectés sans que vous regardiez ce rapport.');
  if (verdict === 'ok' && rows.length > 0)
    nextSteps.push('Tout fonctionne : après la durée d’observation conseillée, activez la vague suivante.');

  const headline =
    verdict === 'ok'
      ? `${published} automatisation(s) ont publié sans erreur sur ${days} jour(s).`
      : verdict === 'attention'
        ? 'Aucun problème bloquant, mais des points demandent votre attention.'
        : 'Des automatisations sont en erreur ou des permissions manquent.';

  return {
    generatedAt: now.toISOString(),
    periodDays: days,
    verdict,
    headline,
    active: rows.length,
    published,
    waiting,
    failing,
    automations: rows,
    errors: [...errors.values()].sort((a, b) => b.count - a.count),
    permissions,
    other,
    autonomy: {
      level: settings.autonomy,
      emergencyStop: settings.emergencyStop,
      suspended: settings.suspended,
      watching: settings.watchEnabled,
      lastWatchAt: settings.lastWatchAt,
      corrections: decisions
        .slice(0, 10)
        .map((d) => ({ at: d.createdAt.toISOString(), kind: d.kind, automationKey: d.automationKey, summary: d.summary })),
      correctionsCount: decisions.length,
      openFindings: findings.filter((f) => f.status === 'OPEN' || f.status === 'PREPARED').length,
    },
    nextSteps,
  };
}

const SLOT_LABEL = (key: string): string => slotOfAutomation(key)?.name ?? '—';

/** Version texte (à copier dans une demande d'aide) : aucune donnée de membre ni secret, seulement clés et codes. */
export function reportToText(r: OperationsReport): string {
  const mark = { ok: 'OK', attention: 'ATTENTION', probleme: 'PROBLÈME' }[r.verdict];
  const out = [
    `Rapport de fonctionnement — ${r.generatedAt} — ${r.periodDays} jour(s)`,
    `Verdict : ${mark} — ${r.headline}`,
    `Automatisations actives : ${r.active} (publiées : ${r.published}, en attente : ${r.waiting}, en échec : ${r.failing})`,
    '',
    'Automatisations',
    ...(r.automations.length
      ? r.automations.map(
          (a) =>
            `- ${a.key} [${a.state}] salon #${SLOT_LABEL(a.key)} : ${a.sent} envoyé(s), ${a.failed} échec(s)${a.firstSentAt ? `, première publication ${a.firstSentAt}` : ''}${a.openError ? `, erreur ouverte ${a.openError}` : ''}${a.autoStopped ? ', ARRÊT AUTOMATIQUE' : ''}`,
        )
      : ['- aucune']),
    '',
    'Erreurs',
    ...(r.errors.length ? r.errors.map((e) => `- ${e.key} : ${e.code} × ${e.count}`) : ['- aucune']),
    '',
    'Permissions',
    ...(r.permissions.length
      ? r.permissions.map((p) => `- [${p.severity}] ${p.code}${p.automationKey ? ` (${p.automationKey})` : ''} : ${p.message}`)
      : ['- aucun problème détecté']),
    '',
    `Corrections autonomes (niveau ${r.autonomy.level}${r.autonomy.emergencyStop ? ', ARRÊT D’URGENCE' : ''}${r.autonomy.suspended ? ', SUSPENDU' : ''})`,
    ...(r.autonomy.corrections.length
      ? r.autonomy.corrections.map((c) => `- ${c.at} ${c.kind}${c.automationKey ? ` (${c.automationKey})` : ''} : ${c.summary}`)
      : ['- aucune']),
    '',
    'Prochaines étapes',
    ...(r.nextSteps.length ? r.nextSteps.map((s, i) => `${i + 1}. ${s}`) : ['- rien à faire']),
  ];
  return out.join('\n');
}
