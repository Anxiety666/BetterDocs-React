import Link from 'next/link';
import type { ReactNode } from 'react';
import type { AuthContext } from '@/server/guard';
import { visibleRoutes, type RouteDef } from '@/lib/routes';
import { Avatar } from './avatar';
import { Icon } from './icons';
import { Logo } from './logo';

function LogoutForm({ csrf }: { csrf: string }) {
  return (
    <form method="post" action="/api/auth/logout">
      <input type="hidden" name="csrf" value={csrf} />
      <button type="submit" className="btn w-full justify-start">
        <Icon name="logout" className="size-4" />
        Se déconnecter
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
            <p className="eyebrow mb-2 px-3">{s.title}</p>
            <ul className="space-y-1">
              {items.map((r) => {
                const active = r.href === current;
                return (
                  <li key={r.href}>
                    <Link
                      href={r.href}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                        active ? 'border-crimson/50 bg-crimson/10 text-fg' : 'border-transparent text-dim hover:bg-panel-2 hover:text-fg'
                      }`}
                    >
                      <Icon name={r.icon} className={`size-[18px] ${active ? 'text-crimson' : ''}`} />
                      {r.label}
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
      <div className="min-w-0 leading-tight">
        <p className="truncate text-sm font-semibold">{name}</p>
        <p className="truncate text-xs text-dim">@{ctx.user.username}</p>
      </div>
    </div>
  );
}

/** Coquille des pages privées. La navigation est calculée depuis les permissions effectives de la requête en cours. */
export function AppShell({ ctx, current, title, subtitle, children }: { ctx: AuthContext; current: string; title: string; subtitle?: string; children: ReactNode }) {
  const routes = visibleRoutes(ctx.permissions);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[17rem_1fr]">
      {/* Barre latérale (≥ lg) */}
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-ink/80 p-5 backdrop-blur lg:flex">
        <Logo />
        <div className="hazard my-5 h-1.5 rounded-full opacity-80" aria-hidden="true" />
        <div className="flex-1 overflow-y-auto">
          <NavLinks routes={routes} current={current} />
        </div>
        <div className="space-y-3 border-t border-line pt-4">
          <UserBadge ctx={ctx} />
          <LogoutForm csrf={ctx.csrfToken} />
        </div>
      </aside>

      <div className="min-w-0">
        {/* Barre supérieure mobile : menu déroulant sans JavaScript */}
        <header className="sticky top-0 z-20 border-b border-line bg-ink/90 backdrop-blur lg:hidden">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 [&::-webkit-details-marker]:hidden">
              <Logo />
              <span className="btn !p-2" aria-label="Ouvrir le menu"><Icon name="menu" /></span>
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

        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 lg:py-12">
          {ctx.degraded && (
            <div role="status" className="mb-6 flex items-start gap-3 rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm text-gold">
              <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
              <p>Vos rôles n&apos;ont pas pu être revérifiés auprès de Discord récemment. Les actions sensibles sont suspendues tant que la vérification n&apos;est pas rétablie.</p>
            </div>
          )}
          <div className="mb-8">
            <p className="eyebrow">{ctx.isOwner ? 'Administrateur principal' : 'Espace privé'}</p>
            <h1 className="mt-1 text-3xl font-black uppercase tracking-wide sm:text-4xl">{title}</h1>
            {subtitle && <p className="mt-2 max-w-2xl text-dim">{subtitle}</p>}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
