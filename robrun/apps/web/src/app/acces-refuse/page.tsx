import Link from 'next/link';
import { Icon } from '@/components/icons';
import { Logo } from '@/components/logo';
import { GameIcon } from '@/components/ui/game-icon';
import { ERROR_ICON } from '@/lib/premium-art';
import { DEFAULT_DENIED, DENIED_REASONS } from '@/lib/messages';
import { optionalContext } from '@/server/page-guard';
import { loadPublicSettings } from '@/server/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Accès refusé' };

export default async function AccessDenied({ searchParams }: { searchParams: Promise<{ raison?: string | string[] }> }) {
  const { raison } = await searchParams;
  const key = Array.isArray(raison) ? raison[0] : raison;
  const info = key && Object.hasOwn(DENIED_REASONS, key) ? DENIED_REASONS[key]! : DEFAULT_DENIED;
  const ctx = await optionalContext();

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        <div className="h-0.5 rounded-t-xl bg-crimson" aria-hidden="true" />
        <section className="card rounded-t-none border-t-0 p-8 text-center sm:p-10">
          <div className="flex justify-center">
            <Logo site={await loadPublicSettings()} />
          </div>
          <div className="mx-auto mt-8 flex justify-center">
            <GameIcon id={ERROR_ICON.forbidden} size={96} />
          </div>
          <p className="eyebrow mt-6">Erreur 403</p>
          <h1 className="mt-1 text-3xl font-display font-medium">{info.title}</h1>
          <p className="mx-auto mt-3 max-w-sm text-dim">{info.text}</p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            {ctx ? (
              <>
                <Link href="/" className="btn btn-primary">
                  Retour à mes pages
                </Link>
                <form method="post" action="/api/auth/logout">
                  <input type="hidden" name="csrf" value={ctx.csrfToken} />
                  <button type="submit" className="btn btn-quiet">
                    <Icon name="logout" className="size-4" /> Se déconnecter
                  </button>
                </form>
              </>
            ) : (
              <Link href="/connexion" className="btn btn-primary">
                Retour à la connexion
              </Link>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
