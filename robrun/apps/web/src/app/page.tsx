import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { firstAccessibleRoute } from '@/lib/routes';
import { getDeps } from '@/server/deps';
import { authenticate } from '@/server/guard';

export const dynamic = 'force-dynamic';

/** Aiguillage : connexion, première page accessible ou accès refusé. */
export default async function Home() {
  const outcome = await authenticate(getDeps(), (await headers()).get('cookie'), []);
  if (outcome.status === 'unauthenticated') redirect('/connexion');
  if (outcome.status === 'unavailable') redirect('/acces-refuse?raison=verification-impossible');
  if (outcome.status === 'forbidden') redirect(`/acces-refuse?raison=${outcome.reason}`);
  const target = firstAccessibleRoute(outcome.ctx.permissions);
  redirect(target ?? '/acces-refuse?raison=aucune-permission');
}
