import {
  academyOverview,
  buildOverview,
  dailyDiscoveries,
  countRecentAutomationFailures,
  getActiveSession,
  getNextDeparture,
  identity as idy,
  knowledgeReadiness,
  progression,
  listUpcomingEvents,
  listVisibleAnnouncements,
  readBotStatus,
  type Overview,
} from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { DashboardNews, type DashboardAlert } from '@/components/dashboard-news';
import { DashboardHero, type NextEvent, type Shortcut } from '@/components/dashboard-home';
import { AcademyCard, AssistantCard, DiscoverRow, QuickLinks, TipCard, UniverseWalk } from '@/components/dashboard-hq';
import { MyShortcuts } from '@/components/my-shortcuts';
import { DashboardPriorities } from '@/components/dashboard-priorities';
import { homeProfile, officerActions, staffActions } from '@/lib/home-profile';
import { ProgressGlance } from '@/components/progression/progress-glance';
import { FinanceGlance } from '@/components/finance-glance';
import { DashboardView } from '@/components/dashboard-view';
import { IntelSummary } from '@/components/intel-summary';
import { visibleRoutes } from '@/lib/routes';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tableau de bord' };

/** Phrase courte et concrète pour chaque raccourci (le texte long des routes sert à l'aide et aux infobulles). */
const SHORT: Record<string, string> = {
  '/operations': 'Voir les rendez-vous du clan et dire si vous venez.',
  '/annonces': 'Lire les dernières informations du staff.',
  '/sessions': 'Les serveurs successifs du clan et leurs archives.',
  '/admin/wipe': 'Changer de serveur et repartir de zéro (deux administrateurs).',
  '/classement': 'Voir qui rapporte le plus au clan.',
  '/corrections': 'Corriger une erreur de saisie avec motif et historique.',
  '/finances': 'Le bilan de ce qui a été rapporté et dépensé.',
  '/banque': 'Les recettes, les décaissements et le solde de la caisse.',
  '/membres': 'Retrouver un membre, son rôle et son pseudo.',
  '/profil': 'Votre pseudo ROB RUN et vos données personnelles.',
  '/renseignements': 'Joueurs connectés, serveurs, Wipe estimé et actualités du jeu.',
  '/aide': 'Comprendre les pages et les mots employés.',
  '/admin/operations': 'Créer, modifier ou annuler une opération.',
  '/admin/depart-collectif': 'Planifier le prochain départ du clan et suivre les réponses.',
  '/admin/annonces': 'Publier ou programmer une annonce.',
  '/admin/permissions': 'Choisir ce que chaque rôle peut faire.',
  '/admin/bot': 'Vérifier que le bot Discord fonctionne.',
  '/admin/configuration': 'Nom, logo et message d’accueil du site.',
};

export default async function DashboardPage() {
  const ctx = await requireRoute('/tableau-de-bord');
  const deps = getDeps();
  const name = ctx.user.globalName ?? ctx.user.username;
  const now = deps.now();
  const session = await getActiveSession(deps.prisma);

  let next: NextEvent[] = [];
  if (ctx.permissions.has('events.view')) {
    const events = await listUpcomingEvents(
      deps.prisma,
      {
        discordId: ctx.user.discordId,
        roleIds: ctx.roleIds,
        // Visibilité « membre » uniquement : cette page n'est vérifiée qu'avec dashboard.view (fraîcheur ordinaire) ;
        // la vue élargie de events.update (sensible) reste réservée à /operations, vérifiée à 10 s.
        permissions: new Set([...ctx.permissions].filter((p) => p !== 'events.update')),
        guildId: deps.config.guildId,
      },
      now,
      3,
    );
    next = events
      .filter((e) => e.phase === 'upcoming')
      .map((e) => ({
        id: e.id,
        title: e.title,
        startsAt: e.startsAt,
        objective: e.objective,
        capacity: e.capacity,
        present: e.counts.present,
        myResponse: e.myResponse,
        canRespond: e.canRespond,
      }));
  }

  // Prochain départ collectif : visible avec `events.view` (le même droit que les opérations dont il fait partie).
  const departure = ctx.permissions.has('events.view')
    ? await getNextDeparture(deps.prisma, now)
        .then((d) =>
          d
            ? {
                eventId: d.eventId,
                startsAt: d.startsAt,
                serverName: d.serverName,
                regionLabel: d.regionLabel,
                message: d.message,
                present: d.counts.present,
                maybe: d.counts.maybe,
                absent: d.counts.absent,
              }
            : null,
        )
        .catch(() => null)
    : null;

  let intel: Overview | null = null;
  if (ctx.permissions.has('intel.view')) {
    // Lecture du cache seule : le tableau de bord n'appelle jamais un fournisseur externe et ne doit jamais échouer à cause d'eux.
    intel = await buildOverview({ prisma: deps.prisma, now: deps.now }, { live: false, newsCount: 1 }).catch(() => null);
  }

  // Dernières annonces visibles par CE membre (rôles actuels) : jamais d'annonce ciblée sur un autre rôle.
  const news = ctx.permissions.has('announcements.view')
    ? await listVisibleAnnouncements(deps.prisma, { roleIds: ctx.roleIds, now, limit: 3 })
        .then((list) => list.map((a) => ({ id: a.id, title: a.title, importance: a.importance, pinned: a.pinned, publishAt: a.publishAt })))
        .catch(() => null)
    : null;

  // Alertes : réservées aux administrateurs qui ont le droit de les traiter (même droits que les pages cibles).
  const alerts: DashboardAlert[] = [];
  if (ctx.permissions.has('admin.access') && ctx.permissions.has('automation.view')) {
    const failures = await countRecentAutomationFailures(deps.prisma, now).catch(() => 0);
    if (failures > 0)
      alerts.push({
        id: 'automation',
        tone: 'bad',
        text: `${failures} message(s) automatique(s) n’ont pas pu être publiés ces dernières 24 heures.`,
        href: '/admin/automatisation',
        action: 'Voir les automatisations',
      });
  }
  if (ctx.permissions.has('admin.access') && ctx.permissions.has('settings.view')) {
    const bot = await readBotStatus(deps.prisma).catch(() => null);
    if (bot && bot.state !== 'connected')
      alerts.push({
        id: 'bot',
        tone: 'warn',
        text: 'Le bot Discord ne répond plus : les messages automatiques et les commandes sont à l’arrêt.',
        href: '/admin/bot',
        action: 'Vérifier le bot',
      });
  }

  if (ctx.permissions.has('admin.access') && ctx.permissions.has('wiki.edit')) {
    const ready = await knowledgeReadiness(deps.prisma).catch(() => 'READY' as const);
    if (ready !== 'READY')
      alerts.push({
        id: 'wiki',
        tone: 'warn',
        text:
          ready === 'EMPTY'
            ? 'L’encyclopédie est vide : l’assistant ZOBIUM INTELLIGENCE ne peut répondre à aucune question.'
            : ready === 'NO_INDEX'
              ? 'L’index de recherche de l’encyclopédie est vide : l’assistant ne retrouve aucune fiche.'
              : 'L’import des données de jeu (armes, objets, braquages) semble incomplet.',
        href: '/admin/encyclopedie',
        action: 'Ouvrir l’encyclopédie',
      });
  }

  // Découvertes et progression : lecture seule des fiches PUBLIÉES et de la progression du membre lui-même (droit wiki.view).
  const canWiki = ctx.permissions.has('wiki.view');
  const discoveries = canWiki ? await dailyDiscoveries(deps.prisma, now).catch(() => null) : null;
  const academy = canWiki ? await academyOverview(deps.prisma, ctx.user.id).catch(() => null) : null;

  // Progression : seulement pour le membre lui-même, jamais de donnée financière sans le droit financier ; carte absente si la fonction est désactivée.
  const prog = ctx.permissions.has('profile.view')
    ? await progression
        .getOverview(deps.prisma, { userId: ctx.user.id, canFinance: ctx.permissions.has('contributions.view') }, now)
        .then((o) => (o.enabled ? o : null))
        .catch(() => null)
    : null;

  const favoriteUniverses = await idy
    .getPrefs(deps.prisma, ctx.user.id)
    .then((r) => r.prefs.universes)
    .catch(() => [] as string[]);
  const routes = visibleRoutes(ctx.permissions).filter((r) => r.href !== '/tableau-de-bord' && r.href !== '/admin');
  const toShortcut = (r: (typeof routes)[number]): Shortcut => ({
    href: r.href,
    label: r.navLabel ?? r.label,
    description: SHORT[r.href] ?? r.description,
    icon: r.icon,
  });
  // Les « espaces » (encyclopédie, assistant, académie…) ont leur propre carte ; ici seulement le reste.
  const SPACES = new Set([
    '/encyclopedie',
    '/academie',
    '/zobium-intelligence',
    '/strategie',
    '/renseignements',
    '/aide',
    '/annonces',
    '/operations',
  ]);
  const shortcuts = routes.filter((r) => r.section === 'general' && !SPACES.has(r.href)).map(toShortcut);
  const adminShortcuts = routes
    .filter((r) => r.section === 'admin' && SHORT[r.href])
    .slice(0, 6)
    .map(toShortcut);

  const profile = homeProfile(ctx.permissions);
  // Santé visible seulement avec les droits qui ouvrent les pages cibles des alertes ; sans alerte : « tout fonctionne ».
  const healthVisible =
    ctx.permissions.has('admin.access') && (ctx.permissions.has('settings.view') || ctx.permissions.has('automation.view'));
  const priorities =
    profile === 'staff' ? (
      <DashboardPriorities
        title="Priorités"
        health={healthVisible ? (alerts.length === 0 ? 'ok' : 'attention') : null}
        alertCount={alerts.length}
        actions={staffActions(ctx.permissions)}
      />
    ) : profile === 'officer' ? (
      <DashboardPriorities title="Pour le clan" health={null} alertCount={0} actions={officerActions(ctx.permissions)} />
    ) : null;

  return (
    <AppShell
      ctx={ctx}
      current="/tableau-de-bord"

      title={`Bonjour ${name}`}
      hero={
        <DashboardHero
          name={name}
          session={session ? { name: session.name, serverName: session.serverName } : null}
          next={next}
          canSeeEvents={ctx.permissions.has('events.view')}
          departure={departure}
          canPlanDeparture={ctx.permissions.has('departures.plan')}
          serverNow={now.toISOString()}
          canExplore={canWiki}
          csrf={ctx.csrfToken}
          canRespond={ctx.permissions.has('events.respond')}
        />
      }
    >
      <div className="space-y-10">
        {priorities}
        <MyShortcuts
          userId={ctx.user.id}
          routes={visibleRoutes(ctx.permissions).map((r) => ({ href: r.href, label: r.navLabel ?? r.label }))}
        />
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <DashboardNews alerts={alerts} news={news} />
          </div>
          {discoveries?.tip && (
            <div className={news && news.length + alerts.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'}>
              <TipCard tip={discoveries.tip} />
            </div>
          )}
        </div>
        {discoveries && discoveries.picks.length > 0 && (
          <DiscoverRow picks={discoveries.picks} canStrategy={ctx.permissions.has('wiki.view')} />
        )}
        <UniverseWalk available={routes.map((r) => r.href)} favorites={favoriteUniverses} />
        {(canWiki || prog !== null || ctx.permissions.has('contributions.view')) && (
          <div
            className={`grid gap-4 ${[academy, prog, canWiki, ctx.permissions.has('contributions.view')].filter(Boolean).length >= 3 ? 'lg:grid-cols-[1.5fr_1fr_1fr]' : 'lg:grid-cols-[1.5fr_1fr]'}`}
          >
            {academy && <AcademyCard overview={academy} />}
            {prog && <ProgressGlance o={prog} />}
            {canWiki && <AssistantCard />}
            {ctx.permissions.has('contributions.view') && <FinanceGlance csrfToken={ctx.csrfToken} />}
          </div>
        )}
        {intel && <IntelSummary o={intel} now={now} />}
        <QuickLinks title="Raccourcis" items={shortcuts} />
        <details className="da-fold group" data-u="admin">
          <summary className="da-fold-sum">
            <span>
              <span className="sec-title">L’état du clan</span>
              <span className="mt-1 block text-sm text-dim">Effectifs, répartition des rôles et activité récente</span>
            </span>
            <span className="da-fold-cta group-open:hidden">Afficher</span>
            <span className="da-fold-cta hidden group-open:inline">Replier</span>
          </summary>
          <div className="mt-4">
            <DashboardView csrfToken={ctx.csrfToken} />
          </div>
        </details>
        <QuickLinks title="Pour les responsables" items={adminShortcuts} />
      </div>
    </AppShell>
  );
}
