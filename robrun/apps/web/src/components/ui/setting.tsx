import type { ReactNode } from 'react';

/** Explication d'un réglage d'administration, rédigée pour une personne sans connaissance technique. */
export interface SettingInfo {
  /** Une phrase : ce que c'est. Toujours visible. */
  what: string;
  /** À quoi ça sert. */
  why?: string;
  /** Ce qui change quand on le modifie (et pour qui). */
  effect?: string;
  /** Valeur conseillée, quand il en existe une. Jamais appliquée automatiquement. */
  recommended?: string;
  /** Ce qu'il faut avoir fait avant (salon choisi, droit du bot…). */
  requires?: string;
}

/** Bloc d'aide d'un réglage : phrase visible, valeur recommandée, détails repliables (utilité, conséquences, prérequis). */
export function SettingHelp({ info, id }: { info: SettingInfo; id?: string }) {
  const hasMore = Boolean(info.why ?? info.effect ?? info.requires);
  return (
    <div id={id} className="mt-1 text-xs text-dim">
      <p>
        {info.what}
        {info.recommended && (
          <span className="ml-2 inline-flex items-center rounded-full border border-ok/40 px-2 py-0.5 text-[11px] text-ok">
            Recommandé : {info.recommended}
          </span>
        )}
      </p>
      {hasMore && (
        <details className="group mt-1">
          <summary className="inline-flex cursor-pointer select-none items-center gap-1 py-1 text-[11px] text-muted hover:text-fg">
            Utilité et conséquences
          </summary>
          <dl className="mt-1 space-y-1.5 rounded-lg border border-line bg-black/20 p-3 leading-relaxed">
            {info.why && (
              <div>
                <dt className="font-medium text-fg">À quoi ça sert</dt>
                <dd>{info.why}</dd>
              </div>
            )}
            {info.effect && (
              <div>
                <dt className="font-medium text-fg">Si vous le modifiez</dt>
                <dd>{info.effect}</dd>
              </div>
            )}
            {info.requires && (
              <div>
                <dt className="font-medium text-fg">À prévoir avant</dt>
                <dd>{info.requires}</dd>
              </div>
            )}
          </dl>
        </details>
      )}
    </div>
  );
}

/** Champ : étiquette compréhensible + aide + contrôle. */
export function Field({ label, htmlFor, info, children }: { label: string; htmlFor: string; info?: SettingInfo; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {info && <SettingHelp info={info} id={`${htmlFor}-help`} />}
      <div className={info ? 'mt-2' : undefined}>{children}</div>
    </div>
  );
}

/** Réglages avancés : repliés par défaut, séparés des réglages courants. */
export function AdvancedBlock({
  title = 'Réglages avancés',
  summary = 'Rarement utiles. Les valeurs par défaut conviennent à la plupart des clans.',
  open,
  children,
}: {
  title?: string;
  summary?: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="rounded-xl border border-line px-4" open={open}>
      <summary className="cursor-pointer select-none py-3 text-sm font-medium">
        {title} <span className="ml-1 text-xs font-normal text-dim">· {summary}</span>
      </summary>
      <div className="space-y-5 pb-4 pt-1">{children}</div>
    </details>
  );
}
