import {
  buildOverview,
  countRecentAutomationFailures,
  getActiveSession,
  getNextDeparture,
  knowledgeReadiness,
  listUpcomingEvents,
  listVisibleAnnouncements,
  readBotStatus,
  type Overview,
} from '@robrun/core';
import { formatDate } from '@/lib/format';
import { AppShell } from '@/components/app-shell';
import { DashboardNews, type DashboardAlert } from '@/components/dashboard-news';
import { DashboardHome, type NextEvent, type Shortcut } from '@/components/dashboard-home';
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

  const routes = visibleRoutes(ctx.permissions).filter((r) => r.href !== '/tableau-de-bord' && r.href !== '/admin');
  const toShortcut = (r: (typeof routes)[number]): Shortcut => ({
    href: r.href,
    label: r.navLabel ?? r.label,
    description: SHORT[r.href] ?? r.description,
    icon: r.icon,
  });
  const shortcuts = routes.filter((r) => r.section === 'general').map(toShortcut);
  const adminShortcuts = routes
    .filter((r) => r.section === 'admin' && SHORT[r.href])
    .slice(0, 6)
    .map(toShortcut);

  return (
    <AppShell
      ctx={ctx}
      current="/tableau-de-bord"
      title={`Bonjour ${name}`}
      subtitle="Votre point de départ : la prochaine opération, vos raccourcis et l’état du clan."
    >
      <div className="space-y-10">
        {session && (
          <p className="card flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm" aria-label="Session de jeu active">
            <span className="rounded-full border border-ok/40 px-2 py-0.5 text-xs text-ok">Session active</span>
            <strong>{session.name}</strong>
            <span className="text-dim">
              Serveur : {session.serverName} · depuis le {formatDate(session.startedAt)} — les chiffres du clan ci-dessous ne comptent que
              cette session.
            </span>
          </p>
        )}
        <DashboardHome
          next={next}
          canSeeEvents={ctx.permissions.has('events.view')}
          departure={departure}
          canPlanDeparture={ctx.permissions.has('departures.plan')}
          serverNow={now.toISOString()}
          shortcuts={shortcuts}
          adminShortcuts={adminShortcuts}
        />
        <DashboardNews alerts={alerts} news={news} />
        {intel && <IntelSummary o={intel} now={now} />}
        <section aria-labelledby="dh-etat" className="space-y-3">
          <h2 id="dh-etat" className="text-lg font-display font-medium">
            L’état du clan
          </h2>
          <DashboardView csrfToken={ctx.csrfToken} />
        </section>
      </div>
    </AppShell>
  );
}
