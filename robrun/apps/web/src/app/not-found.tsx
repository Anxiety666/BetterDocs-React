import Link from 'next/link';
import { Logo } from '@/components/logo';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <p className="eyebrow">Erreur 404</p>
      <h1 className="text-3xl font-black uppercase">Page introuvable</h1>
      <p className="text-dim">Cette adresse ne mène nulle part.</p>
      <Link href="/" className="btn btn-primary">
        Retour à l&apos;accueil
      </Link>
    </main>
  );
}
