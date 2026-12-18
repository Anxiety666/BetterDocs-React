import Link from 'next/link';
import type { progression } from '@robrun/core';
import { RARITY_STYLE } from './trophy-art';

/** Carte « Progression » de l'accueil : niveau, prochain palier, défi en cours, dernier trophée, objectif du clan. Sobre : un seul lien, aucune animation. */
export function ProgressGlance({ o }: { o: Awaited<ReturnType<typeof progression.getOverview>> }) {
  const lp = o.level;
  const challenge = o.challenges.find((c) => c.state === 'ACTIVE');
  const goal = o.goals.find((g) => g.state === 'ACTIVE');
  const last = o.recent[0];
  const near = o.near[0];
  return (
    <section className="tile h-full" data-u="progress" aria-labelledby="dh-prog">
      <div className="flex items-center gap-4">
        <div
          className="level-orb level-orb-sm"
          style={{ '--p': Math.round(lp.ratio * 100) } as React.CSSProperties}
          role="img"
          aria-label={`Niveau ${lp.level}`}
        >
          <span className="stat-num text-xl">{lp.level}</span>
        </div>
        <div className="min-w-0">
          <h2 id="dh-prog" className="display text-xl">
            PROGRESSION
          </h2>
          <p className="text-sm text-dim">
            {o.band.name}
            {o.equippedTitle ? ` · ${o.equippedTitle.label}` : ''}
          </p>
        </div>
      </div>
      <div
        className="xp-bar xp-bar-thin"
        role="progressbar"
        aria-label="Progression vers le niveau suivant"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(lp.ratio * 100)}
      >
        <span style={{ width: `${Math.round(lp.ratio * 100)}%` }} />
      </div>
      <ul className="space-y-1.5 text-sm text-dim">
        {near && (
          <li>
            Prochain palier : <span className="text-fg">{near.label}</span> ({near.value}/{near.target})
          </li>
        )}
        {challenge && (
          <li>
            Défi : <span className="text-fg">{challenge.title}</span> ({challenge.value}/{challenge.target})
          </li>
        )}
        {last && (
          <li>
            Dernier trophée : <span className="text-fg">{last.name}</span> ({RARITY_STYLE[last.rarity].label})
          </li>
        )}
        {goal && (
          <li>
            Objectif du clan : <span className="text-fg">{goal.title}</span> ({Math.min(goal.value, goal.target)}/{goal.target})
          </li>
        )}
      </ul>
      <Link href="/progression" className="btn min-h-11 w-fit">
        Ouvrir la progression
      </Link>
    </section>
  );
}
