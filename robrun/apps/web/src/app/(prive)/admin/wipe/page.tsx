import { notFound } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { WipeAdmin } from '@/components/wipe-admin';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Wipe (changement de serveur)' };

export default async function WipePage() {
  const ctx = await requireRoute('/admin/wipe');
  // Réservé aux administrateurs principaux : un autre titulaire de la permission ne voit pas la page.
  if (!ctx.isOwner) notFound();
  return (
    <AppShell
      ctx={ctx}
      current="/admin/wipe"
      title="Wipe : changement de serveur"
      subtitle="Clôturer la session de jeu actuelle et repartir de zéro, avec la validation d’un second administrateur principal."
    >
      <WipeAdmin csrf={ctx.csrfToken} />
    </AppShell>
  );
}
