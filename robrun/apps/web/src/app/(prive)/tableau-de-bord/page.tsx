import { listUpcomingEvents } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { DashboardHome, type NextEvent, type Shortcut } from '@/components/dashboard-home';
import { DashboardView } from '@/components/dashboard-view';
import { visibleRoutes } from '@/lib/routes';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tableau de bord' };

/** Phrase courte et concrète pour chaque raccourci (le texte long des routes sert à l'aide et aux infobulles). */
const SHORT: Record<string, string> = {
  '/operations': 'Voir les rendez-vous du clan et dire si vous venez.',
  '/annonces': 'Lire les dernières informations du staff.',
  '/classement': 'Voir qui rapporte le plus au clan.',
  '/finances': 'Le bilan de ce qui a été rapporté et dépensé.',
  '/banque': 'Les recettes, les décaissements et le solde de la caisse.',
  '/membres': 'Retrouver un membre, son rôle et son pseudo.',
  '/profil': 'Votre pseudo ROB RUN et vos données personnelles.',
  '/aide': 'Comprendre les pages et les mots employés.',
  '/admin/operations': 'Créer, modifier ou annuler une opération.',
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
        <DashboardHome
          next={next}
          canSeeEvents={ctx.permissions.has('events.view')}
          serverNow={now.toISOString()}
          shortcuts={shortcuts}
          adminShortcuts={adminShortcuts}
        />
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
