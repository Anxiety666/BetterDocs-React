import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { Icon } from '@/components/icons';
import { visibleRoutes, type RouteDef } from '@/lib/routes';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Administration' };

export default async function AdminHome() {
  const ctx = await requireRoute('/admin');
  const { prisma } = getDeps();
  const [roles, grants, members] = await Promise.all([
    prisma.discordRole.count({ where: { deletedAt: null } }),
    prisma.rolePermission.count(),
    prisma.user.count({ where: { inGuild: true } }),
  ]);
  const visible = visibleRoutes(ctx.permissions);
  // Centre d'administration : actions courantes d'un côté, réglages sensibles de l'autre. La liste des membres y est aussi rappelée.
  const pick = (hrefs: string[]) => visible.filter((r) => hrefs.includes(r.href));
  const sections: { title: string; text: string; tools: RouteDef[]; careful?: boolean }[] = [
    {
      title: 'Au quotidien',
      text: 'Les tâches courantes : sans risque pour les droits d’accès.',
      tools: pick(['/admin/operations', '/admin/annonces', '/membres']),
    },
    {
      title: 'Site et bot',
      text: 'Automatisations Discord, apparence du site et santé du bot.',
      tools: pick(['/admin/automatisation', '/admin/configuration', '/admin/bot']),
    },
    {
      title: 'Accès et sécurité',
      text: 'Ce qui décide de qui peut voir et faire quoi, et ce qui touche aux données personnelles. Chaque action est journalisée ; les plus sensibles demandent une confirmation.',
      tools: pick(['/admin/permissions', '/admin/confidentialite', '/admin/audit', '/admin/wipe']),
      careful: true,
    },
  ];
  // Filet de sécurité : tout outil d'administration autorisé mais non rangé ci-dessus apparaît quand même ici.
  const placed = new Set(sections.flatMap((s) => s.tools.map((t) => t.href)));
  const others = visible.filter((r) => r.section === 'admin' && r.href !== '/admin' && !placed.has(r.href));
  if (others.length) sections.push({ title: 'Autres outils', text: 'Autres outils autorisés pour votre rôle.', tools: others });
  const shown = sections.filter((g) => g.tools.length > 0);

  return (
    <AppShell
      ctx={ctx}
      current="/admin"
      title="Centre d'administration"
      subtitle="Les outils des responsables, rangés par usage. Chaque action est contrôlée côté serveur et journalisée."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ['Rôles Discord synchronisés', roles],
          ['Permissions accordées', grants],
          ['Membres connus', members],
        ].map(([label, value]) => (
          <div key={label as string} className="card p-5">
            <p className="eyebrow">{label}</p>
            <p className="mt-2 text-4xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      {shown.length ? (
        <div className="mt-10 space-y-10">
          {shown.map((g) => (
            <section key={g.title} aria-labelledby={`g-${g.title}`}>
              <h2 id={`g-${g.title}`} className="text-lg font-display font-medium">
                {g.title}
              </h2>
              <p className={`mb-3 mt-1 max-w-2xl text-sm ${g.careful ? 'text-gold' : 'text-dim'}`}>{g.text}</p>
              <ul className="grid gap-4 sm:grid-cols-2">
                {g.tools.map((r) => (
                  <li key={r.href}>
                    <Link
                      href={r.href}
                      className={`card flex h-full items-start gap-4 p-5 transition-colors ${g.careful ? 'hover:border-gold/50' : 'hover:border-line-strong'}`}
                    >
                      <Icon name={r.icon} className={`mt-1 size-6 ${g.careful ? 'text-gold' : 'text-signal'}`} />
                      <span>
                        <span className="block text-base font-medium">{r.navLabel ?? r.label}</span>
                        <span className="text-sm text-dim">{r.description}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-10 text-sm text-dim">Votre rôle donne accès à l&apos;administration, mais à aucun outil pour le moment.</p>
      )}
    </AppShell>
  );
}
