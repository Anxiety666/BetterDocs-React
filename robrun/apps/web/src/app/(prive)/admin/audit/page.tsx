import Link from 'next/link';
import { AUDIT_CATEGORIES } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { formatDate } from '@/lib/format';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';
import { CURSOR_PATTERN, listAuditEntries, parseAuditCategory, type AuditEntryView } from '@/server/services/admin';

export const dynamic = 'force-dynamic';
export const metadata = { title: "Journal d'audit" };

const ACTION_LABELS: Record<string, string> = {
  'permission.granted': 'Permission accordée',
  'permission.revoked': 'Permission retirée',
  'permission.escalation_blocked': "Tentative d'élévation bloquée",
  'roles.sync_requested': 'Synchronisation des rôles demandée',
  'login.success': 'Connexion',
  'login.denied': 'Connexion refusée',
  'login.state_invalid': 'Connexion : state invalide',
  logout: 'Déconnexion',
  'role.renamed': 'Rôle renommé',
  'role.deleted': 'Rôle supprimé',
  'member.left': 'Membre parti du serveur',
  'reconcile.changes': 'Réconciliation : changements détectés',
  'profile.updated': 'Profil modifié',
  'announcement.created': 'Annonce créée',
  'announcement.updated': 'Annonce modifiée',
  'announcement.archived': 'Annonce archivée',
  'announcement.restored': 'Annonce restaurée',
  'settings.updated': 'Configuration du site modifiée',
  'settings.logo_set': 'Logo du site remplacé',
  'settings.logo_removed': 'Logo du site retiré',
};
const CATEGORY_LABELS: Record<string, string> = {
  AUTH: 'Authentification',
  PERMISSIONS: 'Permissions',
  SYNC: 'Synchronisation',
  SYSTEM: 'Système',
};

function describe(e: AuditEntryView): string {
  const d = (e.details && typeof e.details === 'object' ? e.details : {}) as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof d.permission === 'string') parts.push(d.permission);
  if (Array.isArray(d.permissions)) parts.push(d.permissions.join(', '));
  if (Array.isArray(d.permissionsRemoved) && d.permissionsRemoved.length)
    parts.push(`permissions retirées : ${d.permissionsRemoved.join(', ')}`);
  if (typeof d.roleName === 'string') parts.push(`rôle « ${d.roleName} »`);
  else if (typeof d.name === 'string') parts.push(`« ${d.name} »`);
  if (typeof d.from === 'string' && typeof d.to === 'string') parts.push(`« ${d.from} » → « ${d.to} »`);
  if (typeof d.raison === 'string') parts.push(d.raison);
  if (typeof d.reason === 'string') parts.push(d.reason);
  if (e.targetType === 'role' && !d.roleName && !d.name) parts.push(`rôle ${e.targetId}`);
  if (e.targetType === 'user') parts.push(`membre ${e.targetId}`);
  return parts.join(' · ');
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ categorie?: string; curseur?: string }> }) {
  const ctx = await requireRoute('/admin/audit');
  const sp = await searchParams;
  const category = parseAuditCategory(sp.categorie);
  const cursor = sp.curseur && CURSOR_PATTERN.test(sp.curseur) ? sp.curseur : null;
  const { entries, nextCursor } = await listAuditEntries(getDeps().prisma, { category, cursor });

  const filterHref = (c: string | null) => (c ? `/admin/audit?categorie=${c}` : '/admin/audit');
  return (
    <AppShell
      ctx={ctx}
      current="/admin/audit"
      title="Journal d'audit"
      subtitle="Historique en lecture seule des connexions, synchronisations et modifications de permissions."
    >
      <AdminGuide
        purpose="Relire qui a fait quoi sur le site : connexions, synchronisations, changements de permissions."
        effect="Rien : cette page est en lecture seule."
        safety="Le journal ne peut être ni modifié ni effacé, y compris par un administrateur ; il ne contient jamais de montant ni de secret."
      />
      <nav aria-label="Filtrer par catégorie" className="mb-5 flex flex-wrap gap-2">
        {[null, ...AUDIT_CATEGORIES].map((c) => (
          <Link
            key={c ?? 'all'}
            href={filterHref(c)}
            aria-current={category === c ? 'true' : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-3 py-1 text-sm lg:min-h-9 ${category === c ? 'border-crimson bg-crimson/15 text-fg' : 'border-line text-dim hover:text-fg'}`}
          >
            {c ? CATEGORY_LABELS[c] : 'Tout'}
          </Link>
        ))}
      </nav>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-line bg-panel-2 text-xs text-dim">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Auteur</th>
                <th className="px-4 py-3">Détails</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {entries.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-dim">
                    Aucune entrée.
                  </td>
                </tr>
              )}
              {entries.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3 text-dim">{formatDate(e.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium">{ACTION_LABELS[e.action] ?? e.action}</span>
                    <span className="ml-2 text-xs text-dim">{CATEGORY_LABELS[e.category] ?? e.category}</span>
                  </td>
                  <td className="px-4 py-3">
                    {e.actorName ?? <span className="text-dim">Système</span>}
                    {e.actorDiscordId && <span className="block font-mono text-xs text-dim">{e.actorDiscordId}</span>}
                  </td>
                  <td className="px-4 py-3 text-dim">{describe(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mt-4 flex justify-between text-sm">
        {cursor ? (
          <Link href={filterHref(category)} className="btn">
            ← Plus récentes
          </Link>
        ) : (
          <span />
        )}
        {nextCursor && (
          <Link href={`${filterHref(category)}${category ? '&' : '?'}curseur=${nextCursor}`} className="btn">
            Plus anciennes →
          </Link>
        )}
      </div>
    </AppShell>
  );
}
