import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Icon } from '@/components/icons';
import { ScenePhoto } from '@/components/ui/hero';
import { Logo } from '@/components/logo';
import { SiteFooter } from '@/components/site-footer';
import { LOGIN_ERRORS } from '@/lib/messages';
import { getDeps } from '@/server/deps';
import { authenticate } from '@/server/guard';
import { loadBrand, loadPublicSettings } from '@/server/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Connexion' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erreur?: string | string[] }> }) {
  // Déjà connecté (et toujours autorisé) : inutile de repasser par Discord.
  const outcome = await authenticate(getDeps(), (await headers()).get('cookie'), []);
  if (outcome.status === 'ok') redirect('/');

  const [site, brand] = await Promise.all([loadPublicSettings(), loadBrand()]);
  const { erreur } = await searchParams;
  const code = Array.isArray(erreur) ? erreur[0] : erreur;
  const message = code ? (Object.hasOwn(LOGIN_ERRORS, code) ? LOGIN_ERRORS[code] : LOGIN_ERRORS['echec-connexion']) : null;

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.25fr_1fr]" data-u="home">
      <aside className="hero relative flex min-h-0 flex-col justify-between gap-4 !rounded-none p-5 sm:min-h-[18rem] sm:p-10 lg:min-h-screen lg:p-14">
        <ScenePhoto name="login" />
        <Logo site={site} />
        <div className="relative max-w-xl py-2 sm:py-10 lg:py-0">
          <p className="da-label">{brand.platformName} · ESPACE PRIVÉ</p>
          <p className="display mt-2 text-3xl sm:mt-3 sm:text-5xl lg:text-6xl">
            Le quartier général du <span className="u-text">clan</span>
          </p>
          <p className="mt-5 hidden max-w-md text-base text-fg/80 sm:block sm:text-lg">
            Opérations, encyclopédie du jeu, préparation d’équipement, Académie et classement : tout ce dont les joueurs ont besoin, réservé
            aux membres.
          </p>
        </div>
        <p className="eyebrow hidden lg:block">Espace privé · {site.displayName}</p>
      </aside>
      <div className="flex items-start justify-center px-4 py-6 sm:items-center sm:py-10 lg:py-12">
        <section className="da-board da-brackets w-full max-w-md p-6 sm:p-9">
          <h1 className="display text-3xl">Accès réservé</h1>
          <p className="mt-2 text-sm text-dim sm:mt-3 sm:text-base">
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
          <a href="/api/auth/login" className="btn btn-primary mt-5 w-full !min-h-14 !text-[0.9375rem] min-w-0 sm:mt-8 sm:!text-lg">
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
