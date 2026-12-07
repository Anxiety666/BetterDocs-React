import Link from 'next/link';
import type { ReactNode } from 'react';
import type { AuthContext } from '@/server/guard';
import { visibleRoutes, type RouteDef } from '@/lib/routes';
import { Avatar } from './avatar';
import { Icon } from './icons';
import { Logo } from './logo';
import { SiteFooter } from './site-footer';
import { ShellFrame, SidebarToggle } from './shell-frame';
import { loadPublicSettings } from '@/server/site';

function LogoutForm({ csrf }: { csrf: string }) {
  return (
    <form method="post" action="/api/auth/logout">
      <input type="hidden" name="csrf" value={csrf} />
      <button type="submit" className="btn w-full justify-start" title="Se déconnecter">
        <Icon name="logout" className="size-4" />
        <span className="group-data-[collapsed=true]/shell:lg:sr-only">Se déconnecter</span>
      </button>
    </form>
  );
}

function NavLinks({ routes, current }: { routes: RouteDef[]; current: string }) {
  const sections: { key: RouteDef['section']; title: string }[] = [
    { key: 'general', title: 'Espace' },
    { key: 'admin', title: 'Administration' },
  ];
  return (
    <nav aria-label="Navigation principale" className="space-y-6">
      {sections.map((s) => {
        const items = routes.filter((r) => r.section === s.key);
        if (items.length === 0) return null;
        return (
          <div key={s.key}>
            <p className="eyebrow mb-2 px-3 !text-xs group-data-[collapsed=true]/shell:lg:sr-only">{s.title}</p>
            <ul className="space-y-1">
              {items.map((r) => {
                const active = r.href === current;
                return (
                  <li key={r.href}>
                    <Link
                      href={r.href}
                      aria-current={active ? 'page' : undefined}
                      title={r.label}
                      className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                        active
                          ? 'bg-panel-2 text-fg before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-crimson'
                          : 'text-dim hover:bg-panel hover:text-fg'
                      }`}
                    >
                      <Icon name={r.icon} className={`size-[18px] ${active ? 'text-signal' : ''}`} />
                      <span className="group-data-[collapsed=true]/shell:lg:sr-only">{r.label}</span>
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
  const site = await loadPublicSettings();
  return (
    <ShellFrame>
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
        <div className="my-6 h-px bg-line" aria-hidden="true" />
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <NavLinks routes={routes} current={current} />
        </div>
        <div className="space-y-3 border-t border-line pt-4">
          <UserBadge ctx={ctx} />
          <LogoutForm csrf={ctx.csrfToken} />
          <SidebarToggle />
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
            <div className="space-y-5 border-t border-line p-4">
              <NavLinks routes={routes} current={current} />
              <div className="space-y-3 border-t border-line pt-4">
                <UserBadge ctx={ctx} />
                <LogoutForm csrf={ctx.csrfToken} />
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
          {children}
          <SiteFooter className="mt-16" />
        </main>
      </div>
    </ShellFrame>
  );
}
