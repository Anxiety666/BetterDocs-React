import { getNextDeparture, identity as idy, listUpcomingEvents } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { EnPartie, type PocketEvent, type PocketLink } from '@/components/pocket/en-partie';
import { visibleRoutes } from '@/lib/routes';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'En partie' };

/** Accès rapides proposés par défaut (seules les pages que le membre peut déjà ouvrir sont gardées). */
const DEFAULT_LINKS = ['/strategie', '/encyclopedie', '/zobium-intelligence', '/operations', '/renseignements', '/commandement'];

export default async function PocketPage() {
  const ctx = await requireRoute('/en-partie');
  const deps = getDeps();
  const now = deps.now();
  const routes = visibleRoutes(ctx.permissions);
  const byHref = new Map(routes.map((r) => [r.href, r]));
  const prefs = (await idy.getPrefs(deps.prisma, ctx.user.id).catch(() => null))?.prefs ?? null;

  // Les raccourcis personnels (préférences) passent en premier ; ils ne donnent aucun droit : seules les pages déjà autorisées sont gardées.
  const wanted = [...(prefs?.shortcuts ?? []), ...DEFAULT_LINKS];
  const links: PocketLink[] = [];
  for (const href of wanted) {
    const base = href.split('?')[0]!;
    const r = byHref.get(base);
    if (r && !links.some((l) => l.href === base) && base !== '/en-partie') links.push({ href: base, label: r.navLabel ?? r.label });
    if (links.length >= 8) break;
  }

  let event: PocketEvent | null = null;
  let departure: { startsAt: string; serverName: string | null; regionLabel: string } | null = null;
  if (ctx.permissions.has('events.view')) {
    const events = await listUpcomingEvents(
      deps.prisma,
      {
        discordId: ctx.user.discordId,
        roleIds: ctx.roleIds,
        // Même règle que le tableau de bord : visibilité « membre » seulement (events.update est sensible).
        permissions: new Set([...ctx.permissions].filter((p) => p !== 'events.update')),
        guildId: deps.config.guildId,
      },
      now,
      3,
    );
    const first = events.find((e) => e.phase === 'upcoming');
    if (first)
      event = { id: first.id, title: first.title, startsAt: first.startsAt, objective: first.objective, myResponse: first.myResponse };
    const d = await getNextDeparture(deps.prisma, now).catch(() => null);
    if (d) departure = { startsAt: d.startsAt, serverName: d.serverName, regionLabel: d.regionLabel };
  }

  return (
    <AppShell
      ctx={ctx}
      current="/en-partie"
      title="En partie"
      pageIcon="emb-pocket"
      subtitle="Tout ce qu’il faut sous le pouce pendant que vous jouez : rien n’est envoyé au jeu."
    >
      <EnPartie
        userId={ctx.user.id}
        links={links}
        event={event}
        departure={departure}
        serverNow={now.toISOString()}
        density={prefs?.density ?? 'detailed'}
        reduceMotion={prefs?.reduceMotion ?? null}
        canAsk={ctx.permissions.has('wiki.view')}
      />
    </AppShell>
  );
}
