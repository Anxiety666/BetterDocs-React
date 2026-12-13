import Link from 'next/link';
import type { ReactNode } from 'react';
import { LEGAL_UPDATED, readLegalInfo } from '@/lib/legal';
import { loadPublicSettings } from '@/server/site';
import { Logo } from './logo';
import { SiteFooter } from './site-footer';

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

/** Mise en page des pages légales publiques : sommaire, sections numérotées, lecture confortable (≤ 70 caractères). */
export async function LegalPage({ title, intro, sections }: { title: string; intro: string; sections: LegalSection[] }) {
  const site = await loadPublicSettings();
  const legal = readLegalInfo();
  return (
    <div className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-8 lg:py-12">
      <header className="flex items-center justify-between gap-4">
        <Link href="/connexion" aria-label="Retour à la connexion">
          <Logo site={site} />
        </Link>
        <Link href="/connexion" className="btn">
          Retour à la connexion
        </Link>
      </header>

      <div className="mt-12 grid gap-10 lg:grid-cols-[15rem_1fr]">
        <nav aria-label="Sommaire" className="lg:sticky lg:top-8 lg:self-start">
          <p className="eyebrow mb-3">Sommaire</p>
          <ol className="space-y-1 border-l border-line text-sm">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className="-ml-px flex min-h-11 items-center border-l border-transparent py-1 pl-4 text-dim hover:border-crimson hover:text-fg"
                >
                  {i + 1}. {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <main id="contenu" tabIndex={-1} className="min-w-0 outline-none">
          <p className="eyebrow">Dernière mise à jour : {LEGAL_UPDATED}</p>
          <h1 className="mt-1 font-display text-3xl font-medium sm:text-4xl">{title}</h1>
          <p className="mt-4 max-w-[70ch] text-dim">{intro}</p>

          {!legal.publisher || !legal.email ? (
            <p role="note" className="mt-6 max-w-[70ch] rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm">
              Les coordonnées de l&apos;éditeur ne sont pas encore renseignées sur ce site : {!legal.publisher && "nom de l'éditeur"}
              {!legal.publisher && !legal.email && ' et '}
              {!legal.email && 'adresse de contact'}.
            </p>
          ) : null}

          <div className="mt-10 space-y-12">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-t`} className="scroll-mt-8">
                <h2 id={`${s.id}-t`} className="font-display text-2xl font-medium">
                  {i + 1}. {s.title}
                </h2>
                <div className="legal-prose mt-4 max-w-[70ch] space-y-3 text-dim">{s.body}</div>
              </section>
            ))}
          </div>
          <SiteFooter className="mt-16" />
        </main>
      </div>
    </div>
  );
}

/** Bloc de contact de l'éditeur (valeurs de l'environnement ; sinon mention explicite, jamais de valeur inventée). */
export function ContactBlock() {
  const { publisher, email } = readLegalInfo();
  return (
    <div className="card p-4 text-fg">
      <p>
        <span className="text-muted">Éditeur et responsable du traitement : </span>
        {publisher ?? <em className="text-gold">non renseigné</em>}
      </p>
      <p className="mt-1">
        <span className="text-muted">Contact : </span>
        {email ? (
          <a href={`mailto:${email}`} className="underline underline-offset-4">
            {email}
          </a>
        ) : (
          <em className="text-gold">adresse non renseignée</em>
        )}
      </p>
    </div>
  );
}
