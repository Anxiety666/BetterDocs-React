import Link from 'next/link';
import { Logo } from '@/components/logo';
import { GameIcon } from '@/components/ui/game-icon';
import { ERROR_ICON } from '@/lib/premium-art';
import { loadPublicSettings } from '@/server/site';

export default async function NotFound() {
  const site = await loadPublicSettings();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo site={site} />
      <GameIcon id={ERROR_ICON.notFound} size={96} />
      <p className="eyebrow">Erreur 404</p>
      <h1 className="text-3xl font-display font-medium">Page introuvable</h1>
      <p className="text-dim">Cette adresse ne mène nulle part.</p>
      <Link href="/" className="btn btn-primary">
        Retour à l&apos;accueil
      </Link>
    </main>
  );
}
