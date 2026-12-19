import Link from 'next/link';

/** Pied de page commun (pages privées et publiques) : liens vers les pages légales, accessibles sans connexion. */
export function SiteFooter({ className = '' }: { className?: string }) {
  return (
    <footer className={`border-t border-line pt-6 text-sm text-muted ${className}`}>
      <nav aria-label="Informations légales" className="flex flex-wrap items-center gap-x-6">
        <Link href="/conditions-utilisation" className="inline-block py-3 underline-offset-4 hover:text-fg hover:underline">
          Conditions d&apos;utilisation
        </Link>
        <Link href="/confidentialite" className="inline-block py-3 underline-offset-4 hover:text-fg hover:underline">
          Politique de confidentialité
        </Link>
      </nav>
      <p className="pb-2 text-xs">Illustrations générées par IA, originales : ce ne sont pas des images du jeu ROB RUN.</p>
    </footer>
  );
}
