import Link from 'next/link';
import { LogoutFormShell } from './logout-form';
import type { ReactNode } from 'react';
import type { AuthContext } from '@/server/guard';
import { NAV_GROUPS, navItems, parentRoute, visibleRoutes, type RouteDef } from '@/lib/routes';
import { UNIVERSES, headerVariantOf, sceneOf, universeOf } from '@/lib/universe';
import { PageHero, type HeaderVariant } from './ui/hero';
import { MobileNav, type TabItem } from './mobile-nav';
import { Avatar } from './avatar';
import { Icon } from './icons';
import { Logo } from './logo';
import { SiteFooter } from './site-footer';
import { ShellFrame, SidebarToggle } from './shell-frame';
import { countFailedFinancialNotifications, identity as idy } from '@robrun/core';
import { loadGameImages } from '@/server/game-images';
import { GameImagesProvider } from './assets/game-images';
import { getDeps } from '@/server/deps';
import { loadPublicSettings } from '@/server/site';
import { PrefsSeed } from './identity/prefs-seed';
import { GuideButton, WelcomeGuide, type GuideStep } from './welcome-guide';
import { NavBadge } from './nav-badge';
import { NavSection } from './nav-section';
import { QuickNavButton, QuickNavDialog, QuickNavIconButton, type QuickNavItem } from './quick-nav';

function LogoutForm({ csrf }: { csrf: string }) {
  return (
    <LogoutFormShell csrf={csrf}>
      <button type="submit" className="btn w-full justify-start" title="Se déconnecter">
        <Icon name="logout" className="size-4" />
        <span className="group-data-[collapsed=true]/shell:lg:sr-only">Déconnexion</span>
      </button>
    </LogoutFormShell>
  );
}

function NavLinks({ routes, current, skip = [] }: { routes: RouteDef[]; current: string; skip?: RouteDef['group'][] }) {
  const render = (g: (typeof NAV_GROUPS)[number]) => {
    const items = navItems(routes, g.id);
    if (items.length === 0) return null;
    return (
      <div key={g.id} data-u={universeOf(items[0]!.href)}>
        <NavSection
          id={g.id}
          title={g.title}
          hasCurrent={items.some((r) => r.href === current)}
          defaultOpen={g.admin === true || (!current.startsWith('/admin') && (g.id === 'home' || g.id === 'explore'))}
        >
          <ul className="space-y-1">
            {items.map((r) => {
              const active = r.href === current;
              const label = r.navLabel ?? r.label;
              return (
                <li key={r.href} data-u={universeOf(r.href)}>
                  <Link
                    href={r.href}
                    aria-current={active ? 'page' : undefined}
                    title={r.description}
                    className={`nav-link ${active ? 'nav-link-on' : ''}`}
                  >
                    <span className="nav-ico" aria-hidden="true">
                      <Icon name={r.icon} className="size-[18px]" />
                    </span>
                    <span className="group-data-[collapsed=true]/shell:lg:sr-only">{label}</span>
                    {r.href === '/notifications' && <NavBadge />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </NavSection>
      </div>
    );
  };
  const adminGroups = NAV_GROUPS.filter((g) => g.admin && navItems(routes, g.id).length > 0);
  return (
    <nav aria-label="Navigation principale" className="space-y-6">
      {current.startsWith('/admin') ? (
        <>
          {adminGroups.length > 0 && (
            <details open={current.startsWith('/admin')} className="nav-admin group/adm mt-6" data-u="admin">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-xl px-3 text-[0.9375rem] font-medium text-dim hover:text-fg [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-3">
                  <span className="nav-ico" aria-hidden="true">
                    <Icon name="shield" className="size-[18px]" />
                  </span>
                  <span className="group-data-[collapsed=true]/shell:lg:sr-only">Administration</span>
                </span>
                <Icon
                  name="plus"
                  className="size-4 transition-transform group-open/adm:rotate-45 group-data-[collapsed=true]/shell:lg:hidden"
                />
              </summary>
              <div className="mt-2 space-y-5 pb-2">{adminGroups.map(render)}</div>
            </details>
          )}
          {NAV_GROUPS.filter((g) => !g.admin && !skip.includes(g.id)).map(render)}
        </>
      ) : (
        <>
          {NAV_GROUPS.filter((g) => !g.admin && !skip.includes(g.id)).map(render)}
          {adminGroups.length > 0 && (
            <details open={current.startsWith('/admin')} className="nav-admin group/adm mt-6" data-u="admin">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-xl px-3 text-[0.9375rem] font-medium text-dim hover:text-fg [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-3">
                  <span className="nav-ico" aria-hidden="true">
                    <Icon name="shield" className="size-[18px]" />
                  </span>
                  <span className="group-data-[collapsed=true]/shell:lg:sr-only">Administration</span>
                </span>
                <Icon
                  name="plus"
                  className="size-4 transition-transform group-open/adm:rotate-45 group-data-[collapsed=true]/shell:lg:hidden"
                />
              </summary>
              <div className="mt-2 space-y-5 pb-2">{adminGroups.map(render)}</div>
            </details>
          )}
        </>
      )}
    </nav>
  );
}

/** Libellés courts du pied de menu (jamais tronqués). */
const ACCOUNT_SHORT: Record<string, string> = { '/profil': 'Profil', '/profil/atelier': 'Atelier', '/aide': 'Aide' };

/** Compte et aide : toujours visibles au pied de la barre latérale (jamais cachés par le défilement). */
function AccountLinks({ routes, current }: { routes: RouteDef[]; current: string }) {
  const items = navItems(routes, 'help');
  if (items.length === 0) return null;
  return (
    <ul className="flex gap-1 group-data-[collapsed=true]/shell:lg:flex-col" aria-label="Compte et aide">
      {items.map((r) => (
        <li key={r.href} data-u={universeOf(r.href)} className="min-w-0 flex-1">
          <Link
            href={r.href}
            aria-current={r.href === current ? 'page' : undefined}
            title={r.description}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.6875rem] font-medium leading-tight transition-colors duration-150 ${
              r.href === current ? 'u-soft text-fg' : 'text-dim hover:bg-white/5 hover:text-fg'
            }`}
          >
            <Icon name={r.icon} className="size-[18px] shrink-0" />
            <span className="text-center group-data-[collapsed=true]/shell:lg:sr-only">
              {ACCOUNT_SHORT[r.href] ?? r.navLabel ?? r.label}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function UserBadge({ ctx }: { ctx: AuthContext }) {
  const name = ctx.user.globalName ?? ctx.user.username;
  return (
    <div className="flex items-center gap-3">
      <Avatar discordId={ctx.user.discordId} hash={ctx.user.avatar} size={36} name={name} />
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
  pageIcon,
  hero,
  variant,
  back,
  eyebrow,
  children,
}: {
  ctx: AuthContext;
  current: string;
  title: string;
  subtitle?: string;
  /** Emblème d'en-tête propre à la page (sinon celui de l'univers). */
  pageIcon?: string | null;
  /** Remplace le bandeau standard (accueil du joueur). */
  hero?: ReactNode;
  /** Composition de l'en-tête ; par défaut selon la nature de la page (`headerVariantOf`). */
  variant?: HeaderVariant;
  back?: { href: string; label: string };
  eyebrow?: string;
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
  const gameImages = await loadGameImages();
  const universe = universeOf(current);
  // Retour vers la page parente (pages imbriquées), seulement si le membre peut l'ouvrir : jamais de lien inutilisable.
  const parent = parentRoute(current);
  const defaultBack =
    parent && visibleRoutes(ctx.permissions).some((r) => r.href === parent.href)
      ? { href: parent.href, label: parent.navLabel ?? parent.label }
      : undefined;
  const has = (h: string) => routes.some((r) => r.href === h);
  const candidates: (TabItem | null)[] = [
    has('/tableau-de-bord') ? { href: '/tableau-de-bord', label: 'Accueil', icon: 'dashboard' } : null,
    has('/encyclopedie')
      ? { href: '/encyclopedie', label: 'Explorer', icon: 'globe', match: ['/encyclopedie', '/academie', '/renseignements'] }
      : null,
    has('/zobium-intelligence')
      ? { href: '/zobium-intelligence', label: 'ZOBIUM', icon: 'bot', match: ['/zobium-intelligence', '/strategie'] }
      : null,
    has('/operations') ? { href: '/operations', label: 'Opérations', icon: 'calendar' } : null,
  ];
  const tabs = candidates.filter((t): t is TabItem => t !== null);
  const steps = guideSteps(ctx, routes);
  // Alerte visible pour qui peut administrer : des notifications financières n'ont pas pu être publiées sur Discord.
  const failedNotifications =
    ctx.permissions.has('admin.access') && ctx.permissions.has('settings.view')
      ? await countFailedFinancialNotifications(getDeps().prisma).catch(() => 0)
      : 0;
  // Préférences personnelles conservées entre appareils (présentation, animations, favoris) : une seule lecture légère.
  const { prefs } = await idy.getPrefs(getDeps().prisma, ctx.user.id);
  return (
    <ShellFrame>
      <PrefsSeed
        userId={ctx.user.id}
        csrf={ctx.csrfToken}
        prefs={{ shortcuts: prefs.shortcuts, density: prefs.density, reduceMotion: prefs.reduceMotion }}
      />
      <WelcomeGuide steps={steps} />
      <QuickNavDialog items={quickItems} current={current} userId={ctx.user.id} />
      <a
        href="#contenu"
        className="sr-only z-50 rounded-md bg-gold px-3 py-2 font-semibold text-black focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Aller au contenu
      </a>
      {/* Barre latérale (≥ lg), repliable */}
      <aside
        id="navigation-principale"
        className="sticky top-0 hidden h-screen min-w-0 flex-col bg-gradient-to-b from-panel/80 to-ink/80 p-5 shadow-[1px_0_0_rgb(255_255_255/0.05)] lg:flex group-data-[collapsed=true]/shell:lg:px-3"
      >
        <div className="flex items-center justify-between gap-2">
          <Logo site={site} />
        </div>
        <div className="mt-5">
          <QuickNavButton />
        </div>
        <div className="my-3 h-px bg-line" aria-hidden="true" />
        <div className="nav-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <NavLinks routes={routes} current={current} skip={['help']} />
        </div>
        <div className="space-y-3 border-t border-line pt-4">
          <AccountLinks routes={routes} current={current} />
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

      <div className="min-w-0" data-u={universe}>
        {/* Barre supérieure mobile : logo et recherche ; la navigation est en bas (zone du pouce). */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-ink/85 px-4 py-1.5 backdrop-blur-xl lg:hidden">
          <Logo site={site} compact />
          <QuickNavIconButton />
        </header>
        <MobileNav tabs={tabs}>
          <div className="space-y-5">
            <QuickNavButton />
            <NavLinks routes={routes} current={current} />
            <div className="space-y-3 border-t border-white/5 pt-4">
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
        </MobileNav>

        <main
          id="contenu"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl overflow-x-clip px-4 pb-28 pt-4 outline-none sm:px-8 lg:pb-12 lg:pt-8"
        >
          {!back && defaultBack && (
            <Link
              href={defaultBack.href}
              className="mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-dim hover:text-fg lg:min-h-9"
            >
              <span aria-hidden="true">←</span> {defaultBack.label}
            </Link>
          )}
          <div className="mb-3 sm:mb-8">
            {hero ?? (
              <PageHero
                universe={universe}
                eyebrow={eyebrow ?? (ctx.isOwner && universe === 'admin' ? `${UNIVERSES.admin.label} · principal` : undefined)}
                title={title}
                subtitle={subtitle}
                icon={pageIcon}
                variant={variant ?? headerVariantOf(current)}
                back={back}
                scene={sceneOf(current)}
              />
            )}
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
          <GameImagesProvider images={gameImages}>{children}</GameImagesProvider>
          <SiteFooter className="mt-16" />
        </main>
      </div>
    </ShellFrame>
  );
}
