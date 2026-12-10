import Link from 'next/link';
import type { ReactNode } from 'react';
import type { AuthContext } from '@/server/guard';
import { NAV_GROUPS, visibleRoutes, type RouteDef } from '@/lib/routes';
import { Avatar } from './avatar';
import { Icon } from './icons';
import { Logo } from './logo';
import { SiteFooter } from './site-footer';
import { ShellFrame, SidebarToggle } from './shell-frame';
import { countFailedFinancialNotifications } from '@robrun/core';
import { getDeps } from '@/server/deps';
import { loadPublicSettings } from '@/server/site';
import { GuideButton, WelcomeGuide, type GuideStep } from './welcome-guide';
import { QuickNavButton, QuickNavDialog, type QuickNavItem } from './quick-nav';

function LogoutForm({ csrf }: { csrf: string }) {
  return (
    <form method="post" action="/api/auth/logout">
      <input type="hidden" name="csrf" value={csrf} />
      <button type="submit" className="btn w-full justify-start" title="Se déconnecter">
        <Icon name="logout" className="size-4" />
        <span className="group-data-[collapsed=true]/shell:lg:sr-only">Déconnexion</span>
      </button>
    </form>
  );
}

function NavLinks({ routes, current }: { routes: RouteDef[]; current: string }) {
  const firstAdminId = NAV_GROUPS.find((g) => g.admin && routes.some((r) => r.group === g.id))?.id;
  return (
    <nav aria-label="Navigation principale" className="space-y-4">
      {NAV_GROUPS.map((g) => {
        const items = routes.filter((r) => r.group === g.id);
        if (items.length === 0) return null;
        const firstAdmin = g.id === firstAdminId;
        return (
          <div key={g.id} className={firstAdmin ? 'border-t border-line pt-4' : undefined}>
            {firstAdmin && (
              <p className="mb-3 px-3 text-xs font-medium text-signal group-data-[collapsed=true]/shell:lg:sr-only">Administration</p>
            )}
            {!g.admin && <p className="eyebrow mb-1.5 px-3 !text-xs group-data-[collapsed=true]/shell:lg:sr-only">{g.title}</p>}
            <ul className="space-y-0.5">
              {items.map((r) => {
                const active = r.href === current;
                const label = r.navLabel ?? r.label;
                return (
                  <li key={r.href}>
                    <Link
                      href={r.href}
                      aria-current={active ? 'page' : undefined}
                      title={r.description}
                      className={`relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-1 text-sm font-medium transition-colors duration-150 lg:min-h-8 ${
                        active
                          ? 'bg-panel-2 text-fg before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-crimson'
                          : 'text-dim hover:bg-panel hover:text-fg'
                      }`}
                    >
                      <Icon name={r.icon} className={`size-[18px] ${active ? 'text-signal' : ''}`} />
                      <span className="group-data-[collapsed=true]/shell:lg:sr-only">{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function UserBadge({ ctx }: { ctx: AuthContext }) {
  const name = ctx.user.globalName ?? ctx.user.username;
  return (
    <div className="flex items-center gap-3">
      <Avatar discordId={ctx.user.discordId} hash={ctx.user.avatar} size={36} />
      <div className="min-w-0 leading-tight group-data-[collapsed=true]/shell:lg:sr-only">
        <p className="truncate text-sm font-semibold">{name}</p>
        <p className="truncate text-xs text-dim">@{ctx.user.username}</p>
      </div>
    </div>
  );
}

/** Coquille des pages privées. La navigation est calculée depuis les permissions effectives de la requête en cours. */
/** Étapes du guide de bienvenue, limitées à ce que les permissions ACTUELLES du membre lui ouvrent. */
function guideSteps(ctx: AuthContext, routes: RouteDef[]): GuideStep[] {
  const has = (href: string) => routes.some((r) => r.href === href);
  const steps: GuideStep[] = [
    {
      title: 'Bienvenue sur ROB RUN',
      body: 'Cet espace est réservé aux membres du clan. Vos rôles Discord décident de ce que vous voyez : si une page manque, c’est que vos rôles actuels n’y donnent pas accès. Ce guide dure moins d’une minute.',
    },
  ];
  if (has('/operations'))
    steps.push({
      title: 'Les opérations',
      body: 'Ce sont les rendez-vous du clan. Chaque opération affiche un compte à rebours. Répondez « Présent », « Incertain » ou « Absent » : vous pouvez changer d’avis jusqu’au début.',
      href: '/operations',
      cta: 'Voir les opérations',
    });
  if (has('/annonces'))
    steps.push({
      title: 'Les annonces',
      body: 'Le staff y publie les informations importantes. Les plus urgentes sont en haut.',
      href: '/annonces',
      cta: 'Lire les annonces',
    });
  if (has('/finances') || has('/classement') || has('/banque'))
    steps.push({
      title: 'L’argent du clan',
      body: 'Trois pages, trois questions : le Classement dit qui rapporte le plus, les Finances montrent le bilan de ce qui a été saisi, la Banque suit la caisse commune. Tout est en argent virtuel du jeu, jamais de l’argent réel.',
      href: '/aide',
      cta: 'Voir l’explication complète',
    });
  if (has('/profil'))
    steps.push({
      title: 'Votre profil',
      body: 'Renseignez votre pseudo en jeu et une courte présentation. Vous pouvez aussi y demander l’accès ou l’effacement de vos données.',
      href: '/profil',
      cta: 'Ouvrir mon profil',
    });
  if (ctx.permissions.has('admin.access'))
    steps.push({
      title: 'Administration',
      body: 'Vos rôles vous donnent accès à des réglages. Les actions sensibles (permissions, données personnelles) sont toujours journalisées. Les actions dangereuses sont clairement signalées et demandent une confirmation.',
      href: '/admin',
      cta: 'Ouvrir l’administration',
    });
  steps.push({
    title: 'Besoin d’aide ?',
    body: 'La page « Aide et guide » explique chaque page et les mots employés. Sur Discord, tapez /aide pour voir les commandes du bot. Vous pouvez relancer ce guide à tout moment.',
    href: '/aide',
    cta: 'Ouvrir l’aide',
  });
  return steps;
}

export async function AppShell({
  ctx,
  current,
  title,
  subtitle,
  children,
}: {
  ctx: AuthContext;
  current: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const routes = visibleRoutes(ctx.permissions);
  const quickItems: QuickNavItem[] = routes.map((r) => ({
    href: r.href,
    label: r.label,
    description: r.description,
    group: NAV_GROUPS.find((g) => g.id === r.group)?.title ?? 'Administration',
  }));
  const site = await loadPublicSettings();
  const steps = guideSteps(ctx, routes);
  // Alerte visible pour qui peut administrer : des notifications financières n'ont pas pu être publiées sur Discord.
  const failedNotifications =
    ctx.permissions.has('admin.access') && ctx.permissions.has('settings.view')
      ? await countFailedFinancialNotifications(getDeps().prisma).catch(() => 0)
      : 0;
  return (
    <ShellFrame>
      <WelcomeGuide steps={steps} />
      <QuickNavDialog items={quickItems} current={current} />
      <a
        href="#contenu"
        className="sr-only z-50 rounded-md bg-gold px-3 py-2 font-semibold text-black focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Aller au contenu
      </a>
      {/* Barre latérale (≥ lg), repliable */}
      <aside
        id="navigation-principale"
        className="sticky top-0 hidden h-screen min-w-0 flex-col border-r border-line bg-panel/60 p-5 lg:flex group-data-[collapsed=true]/shell:lg:px-3"
      >
        <div className="flex items-center justify-between gap-2">
          <Logo site={site} />
        </div>
        <div className="mt-5">
          <QuickNavButton />
        </div>
        <div className="my-5 h-px bg-line" aria-hidden="true" />
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <NavLinks routes={routes} current={current} />
        </div>
        <div className="space-y-3 border-t border-line pt-4">
          <UserBadge ctx={ctx} />
          <div className="flex items-center gap-2 group-data-[collapsed=true]/shell:lg:flex-col">
            <div className="min-w-0 flex-1 group-data-[collapsed=true]/shell:lg:w-full">
              <LogoutForm csrf={ctx.csrfToken} />
            </div>
            <GuideButton className="btn !p-2.5" label="Revoir le guide de bienvenue">
              <Icon name="info" className="size-4" />
            </GuideButton>
            <SidebarToggle />
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {/* Barre supérieure mobile : menu déroulant sans JavaScript */}
        <header className="sticky top-0 z-20 border-b border-line bg-ink/90 backdrop-blur lg:hidden">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 [&::-webkit-details-marker]:hidden">
              <Logo site={site} />
              <span className="btn !p-2" role="img" aria-label="Ouvrir le menu">
                <Icon name="menu" />
              </span>
            </summary>
            <div className="max-h-[calc(100dvh-4.5rem)] space-y-5 overflow-y-auto overscroll-contain border-t border-line p-4">
              <QuickNavButton />
              <NavLinks routes={routes} current={current} />
              <div className="space-y-3 border-t border-line pt-4">
                <UserBadge ctx={ctx} />
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <LogoutForm csrf={ctx.csrfToken} />
                  </div>
                  <GuideButton className="btn !p-2.5" label="Revoir le guide de bienvenue">
                    <Icon name="info" className="size-4" />
                  </GuideButton>
                </div>
              </div>
            </div>
          </details>
        </header>

        <main id="contenu" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 py-8 outline-none sm:px-8 lg:py-12">
          <div className="mb-8">
            <p className="eyebrow">{ctx.isOwner ? 'Administrateur principal' : 'Espace privé'}</p>
            <h1 className="mt-1 text-3xl font-display font-medium sm:text-4xl">{title}</h1>
            {subtitle && <p className="mt-2 max-w-2xl text-dim">{subtitle}</p>}
          </div>
          {failedNotifications > 0 && (
            <Link
              href="/admin/configuration#notifications-financieres"
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-lg border border-signal/40 bg-signal/10 px-4 py-3 text-sm"
            >
              <Icon name="alert" className="mt-0.5 size-4 shrink-0 text-signal" />
              <span>
                <strong className="font-medium">
                  {failedNotifications} notification{failedNotifications > 1 ? 's' : ''} financière{failedNotifications > 1 ? 's' : ''} non
                  publiée
                  {failedNotifications > 1 ? 's' : ''} sur Discord.
                </strong>{' '}
                Les opérations sont bien enregistrées. Ouvrir la configuration pour voir la cause et relancer l’envoi.
              </span>
            </Link>
          )}
          {children}
          <SiteFooter className="mt-16" />
        </main>
      </div>
    </ShellFrame>
  );
}
