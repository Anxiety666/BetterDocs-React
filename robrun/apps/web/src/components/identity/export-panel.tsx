'use client';

import { useMemo, useState } from 'react';

const OPTIONS = [
  { id: 'avatar', label: 'Mon avatar Discord', hint: 'Sans avatar, votre initiale s’affiche.' },
  { id: 'banner', label: 'Ma bannière', hint: 'L’illustration de fond de la carte.' },
  { id: 'title', label: 'Mon titre équipé', hint: 'Seulement s’il ne dépend pas des finances.' },
  { id: 'specialties', label: 'Mes spécialités', hint: 'Déduites de votre activité réelle (3 actes minimum).' },
  { id: 'trophies', label: 'Mes trophées de la vitrine', hint: 'Jusqu’à quatre, les trophées secrets restent masqués.' },
  { id: 'bio', label: 'Ma devise', hint: 'Texte libre : désactivée par défaut, vous décidez.' },
] as const;
type OptId = (typeof OPTIONS)[number]['id'];
const DEFAULTS: Record<OptId, boolean> = { avatar: true, banner: true, title: true, specialties: true, trophies: true, bio: false };

/**
 * Export de la carte de joueur en PNG (13.5.1). L'image est générée par le site (aucun service externe), toujours en VUE PUBLIQUE :
 * niveau, titre et trophées sans la moindre donnée financière, même pour un membre qui a le droit de les voir. Elle reflète la
 * dernière apparence ENREGISTRÉE.
 */
export function ExportPanel({ dirty }: { dirty: boolean }) {
  const [opts, setOpts] = useState<Record<OptId, boolean>>(DEFAULTS);
  const [stamp, setStamp] = useState(0);
  const [state, setState] = useState<'loading' | 'ok' | 'err'>('loading');
  const query = useMemo(() => OPTIONS.map((o) => `${o.id}=${opts[o.id] ? 1 : 0}`).join('&') + `&v=${stamp}`, [opts, stamp]);
  const src = `/api/identity/card?${query}`;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-3">
        <div className="card overflow-hidden p-2" aria-busy={state === 'loading'}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={src}
            src={src}
            alt="Aperçu de votre carte de joueur exportée"
            width={1080}
            height={600}
            className="h-auto w-full rounded-lg"
            onLoad={() => setState('ok')}
            onError={() => setState('err')}
          />
        </div>
        {state === 'loading' && <p className="text-sm text-dim">Génération de l’aperçu…</p>}
        {state === 'err' && (
          <p role="alert" className="text-sm text-[var(--danger,#e5604e)]">
            L’aperçu n’a pas pu être généré. Réessayez dans un instant ; l’image est fabriquée par le site, sans service externe.
          </p>
        )}
        {dirty && (
          <p className="rounded-lg border border-line bg-panel-2 p-3 text-sm text-dim">
            Vous avez des modifications non enregistrées : la carte exportée montre votre dernière apparence <strong>enregistrée</strong>.
          </p>
        )}
      </div>
      <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="sec-title mb-2">Ce que contient la carte</legend>
          {OPTIONS.map((o) => (
            <label key={o.id} className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1 size-4"
                checked={opts[o.id]}
                onChange={(e) => {
                  setState('loading');
                  setOpts({ ...opts, [o.id]: e.target.checked });
                }}
              />
              <span>
                {o.label}
                <span className="block text-xs text-dim">{o.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="text-xs text-dim">
          Le nom, le niveau et le cadre figurent toujours sur la carte. Elle ne montre jamais vos finances : le niveau affiché est celui que
          voient les autres membres.
        </p>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-primary min-h-11" href={`${src}&download=1`} download="carte-de-joueur.png">
            Télécharger le PNG
          </a>
          <button
            type="button"
            className="btn min-h-11"
            onClick={() => {
              setState('loading');
              setStamp((n) => n + 1);
            }}
          >
            Actualiser l’aperçu
          </button>
        </div>
      </div>
    </div>
  );
}
