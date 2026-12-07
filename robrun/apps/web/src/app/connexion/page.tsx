import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Icon } from '@/components/icons';
import { Logo } from '@/components/logo';
import { SiteFooter } from '@/components/site-footer';
import { LOGIN_ERRORS } from '@/lib/messages';
import { getDeps } from '@/server/deps';
import { authenticate } from '@/server/guard';
import { loadPublicSettings } from '@/server/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Connexion' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erreur?: string | string[] }> }) {
  // Déjà connecté (et toujours autorisé) : inutile de repasser par Discord.
  const outcome = await authenticate(getDeps(), (await headers()).get('cookie'), []);
  if (outcome.status === 'ok') redirect('/');

  const site = await loadPublicSettings();
  const { erreur } = await searchParams;
  const code = Array.isArray(erreur) ? erreur[0] : erreur;
  const message = code ? (Object.hasOwn(LOGIN_ERRORS, code) ? LOGIN_ERRORS[code] : LOGIN_ERRORS['echec-connexion']) : null;

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-panel p-12 lg:flex">
        <Logo site={site} />
        <div className="max-w-md">
          <p className="font-display text-4xl font-medium leading-tight">Le clan, ses comptes et ses annonces, en un seul endroit.</p>
          <p className="mt-4 text-dim">Contributions, trésorerie, classement : tout ce qui compte, réservé aux membres.</p>
        </div>
        <div className="absolute -bottom-24 -right-16 h-72 w-72 rotate-12 border-l-2 border-crimson/70 bg-ink/60" aria-hidden="true" />
        <p className="eyebrow">Espace privé · {site.displayName}</p>
      </aside>
      <div className="flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-md p-2 sm:p-6">
          <div className="lg:hidden">
            <Logo size="lg" site={site} />
          </div>
          <h1 className="mt-10 lg:mt-0 text-2xl font-display font-medium">Accès réservé</h1>
          <p className="mt-3 text-dim">
            Cet espace est réservé aux membres du serveur Discord {site.displayName}. Connectez-vous avec votre compte Discord ; vos rôles
            déterminent vos accès.
          </p>

          {message && (
            <div role="alert" className="mt-6 flex items-start gap-3 rounded-lg border border-crimson/40 bg-crimson/10 p-3 text-sm">
              <Icon name="alert" className="mt-0.5 size-4 shrink-0 text-signal" />
              <p>{message}</p>
            </div>
          )}

          {/* Lien (navigation) et non formulaire : le flux démarre par un GET protégé par un `state` aléatoire. */}
          <a href="/api/auth/login" className="btn btn-primary mt-8 w-full !py-3 text-base">
            <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
              <path d="M19.6 5.3A16.6 16.6 0 0 0 15.5 4l-.2.4a15 15 0 0 1 3.7 1.9 13.6 13.6 0 0 0-12.2 0A15 15 0 0 1 10.5 4.4L10.3 4a16.6 16.6 0 0 0-4.1 1.3C3.6 9.1 2.9 12.800 3.300 16.500A16.700 16.700 0 0 0 8.300 19l1.100-1.800a10.800 10.800 0 0 1-1.700-.8l.4-.3a11.900 11.900 0 0 0 10.200 0l.4.300c-.5.300-1.100.600-1.700.800L18 19a16.700 16.700 0 0 0 5-2.500c.5-4.300-.8-8-3.400-11.200ZM9.700 14.300c-1 0-1.800-.9-1.800-2s.8-2 1.800-2 1.800.9 1.800 2-.8 2-1.800 2Zm4.600 0c-1 0-1.800-.9-1.800-2s.8-2 1.800-2 1.800.9 1.800 2-.8 2-1.800 2Z" />
            </svg>
            Se connecter avec Discord
          </a>
          <p className="mt-4 flex items-start gap-2 text-xs text-dim">
            <Icon name="lock" className="mt-0.5 size-3.5 shrink-0" />
            Nous demandons uniquement votre identité et vos rôles sur le serveur. Aucun mot de passe n&apos;est saisi ici.
          </p>
          <SiteFooter className="mt-10" />
        </section>
      </div>
    </main>
  );
}
