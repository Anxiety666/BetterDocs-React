'use client';

import { useEffect, useState } from 'react';
import type { OperationsReport } from '@robrun/core/src/autopilot/report';
import type { WaveSummary } from '@robrun/core/src/autopilot/waves';
import { api } from '@/lib/client-api';
import { Icon } from '../icons';

/**
 * Mise en service réelle : installation PROGRESSIVE par vagues, rapport de fonctionnement après installation et checklist interactive.
 * Aucune règle ici (le cœur calcule et revérifie tout) ; aucune donnée de membre ; la checklist manuelle reste dans ce navigateur.
 */
const BASE = '/api/admin/autopilot';

// ------------------------------------------------------------------------------------------------------------ choix des vagues
export function WavePicker({
  waves,
  selected,
  onChange,
  disabled,
}: {
  waves: WaveSummary[];
  selected: string[] | null;
  onChange: (next: string[] | null) => void;
  disabled?: boolean;
}) {
  const progressive = selected !== null;
  const first = waves.find((w) => w.ready.length + w.deferred.length > 0)?.id;
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...new Set([...(selected ?? []), id])] : (selected ?? []).filter((x) => x !== id));
  return (
    <fieldset className="tile space-y-3 p-3" disabled={disabled}>
      <legend className="px-1 text-sm font-medium">Activation des automatisations</legend>
      <p className="text-sm text-dim">
        Les salons et les réglages sont préparés en une fois ; seule l’<strong>activation</strong> peut être étalée pour ne pas saturer
        votre serveur de notifications. Chaque groupe est un clic de votre part, rien ne s’active tout seul.
      </p>
      <div role="radiogroup" aria-label="Façon d’activer" className="grid gap-2 sm:grid-cols-2">
        <label className={`tile cursor-pointer p-3 text-sm ${progressive ? 'outline outline-2 outline-fg/70' : ''}`}>
          <input
            type="radio"
            name="ap-activation"
            className="sr-only"
            checked={progressive}
            onChange={() => onChange(first ? [first] : [])}
          />
          <span className="font-medium">
            {progressive ? '● ' : '○ '}Par groupes <span className="chip ml-1">Recommandé</span>
          </span>
          <span className="mt-1 block text-dim">Une catégorie à la fois, avec le volume attendu et un temps d’observation conseillé.</span>
        </label>
        <label className={`tile cursor-pointer p-3 text-sm ${!progressive ? 'outline outline-2 outline-fg/70' : ''}`}>
          <input type="radio" name="ap-activation" className="sr-only" checked={!progressive} onChange={() => onChange(null)} />
          <span className="font-medium">{!progressive ? '● ' : '○ '}Tout d’un coup</span>
          <span className="mt-1 block text-dim">Toutes les automatisations prêtes sont activées maintenant.</span>
        </label>
      </div>
      {progressive && (
        <ol className="space-y-2">
          {waves.map((w, i) => {
            const todo = w.ready.length + w.deferred.length;
            const checked = selected.includes(w.id);
            return (
              <li key={w.id} className="rounded-lg border border-line p-3">
                <label className="flex min-h-11 items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={checked}
                    disabled={todo === 0}
                    onChange={(e) => toggle(w.id, e.target.checked)}
                  />
                  <span className="min-w-0 text-sm">
                    <span className="font-medium">
                      Groupe {i + 1} — {w.label}
                    </span>
                    <span className="mt-0.5 block text-dim">{w.why}</span>
                    <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-dim">
                      <span>{w.ready.length} à activer</span>
                      {w.deferred.length > 0 && <span>{w.deferred.length} préparée(s), en attente</span>}
                      {w.active.length > 0 && <span className="text-ok">✓ {w.active.length} déjà active(s)</span>}
                      {w.held.length > 0 && <span className="text-gold">▲ {w.held.length} bloquée(s) ou à décider</span>}
                      <span>
                        ≈ {w.scheduledPerDay} message(s)/jour
                        {w.alertsMaxPerDay > 0 ? ', + alertes seulement en cas de problème (10 par heure et par salon au plus)' : ''}
                      </span>
                      <span>Observer environ {w.observeHours} h ensuite</span>
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ol>
      )}
    </fieldset>
  );
}

/** Vague proposée par défaut : la première qui a quelque chose à activer. */
export const defaultWaves = (waves: WaveSummary[] | undefined): string[] | null => {
  if (!waves || waves.length === 0) return null;
  const first = waves.find((w) => w.ready.length + w.deferred.length > 0);
  return first ? [first.id] : null;
};

// -------------------------------------------------------------------------------------------------------- rapport de fonctionnement
const VERDICT: Record<OperationsReport['verdict'], { mark: string; label: string; tone: string }> = {
  ok: { mark: '✓', label: 'Tout fonctionne', tone: 'text-ok' },
  attention: { mark: '▲', label: 'À surveiller', tone: 'text-gold' },
  probleme: { mark: '✕', label: 'Problème à corriger', tone: 'text-signal' },
};
const STATE: Record<string, string> = {
  published: '✓ a publié',
  waiting: '… en attente de sa première publication',
  failing: '✕ en échec',
  stopped: '✕ arrêtée automatiquement',
};
const dateFr = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export function OperationsReportPanel({
  csrf,
  onLoaded,
}: {
  csrf: string;
  onLoaded: (verdict: OperationsReport['verdict'] | null) => void;
}) {
  const [data, setData] = useState<{ report: OperationsReport; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    setBusy(true);
    setError(null);
    const r = await api<{ report: OperationsReport; text: string }>(`${BASE}/report`, csrf);
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      onLoaded(null);
      return;
    }
    setData(r.data);
    onLoaded(r.data.report.verdict);
  }
  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Copie impossible : sélectionnez le texte du rapport manuellement.');
    }
  }
  const r = data?.report;
  const v = r ? VERDICT[r.verdict] : null;
  return (
    <section aria-labelledby="ap-oprep" className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ap-oprep" className="font-display text-lg font-medium">
            Rapport de fonctionnement
          </h2>
          <p className="text-sm text-dim">
            Premières publications, erreurs, permissions et corrections autonomes des 7 derniers jours. Lecture seule, sans donnée de
            membre.
          </p>
        </div>
        <button className="btn btn-primary" disabled={busy} onClick={() => void load()}>
          <Icon name="refresh" className="size-4" /> {data ? 'Actualiser' : 'Générer le rapport'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-gold">
          {error}
        </p>
      )}
      {busy && (
        <p role="status" className="text-sm text-dim">
          Contrôle en cours…
        </p>
      )}
      {r && v && (
        <div className="space-y-4" aria-live="polite">
          <p className={`flex items-center gap-2 font-medium ${v.tone}`}>
            <span aria-hidden="true">{v.mark}</span>
            {v.label} <span className="font-normal text-dim">— {r.headline}</span>
          </p>
          <ul className="grid gap-2 sm:grid-cols-4">
            {[
              ['Actives', r.active],
              ['Ont publié', r.published],
              ['En attente', r.waiting],
              ['En échec', r.failing],
            ].map(([k, n]) => (
              <li key={String(k)} className="tile p-3 text-center">
                <span className="stat-num block text-2xl">{n}</span>
                <span className="text-xs text-dim">{k}</span>
              </li>
            ))}
          </ul>

          <div>
            <h3 className="font-medium">Premières publications</h3>
            {r.automations.length === 0 ? (
              <p className="text-sm text-dim">Aucune automatisation active.</p>
            ) : (
              <ul className="mt-1 divide-y divide-line text-sm">
                {r.automations.map((a) => (
                  <li key={a.key} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
                    <span>
                      {a.label} <span className="text-xs text-dim">({a.key})</span>
                    </span>
                    <span className={a.state === 'published' ? 'text-ok' : a.state === 'waiting' ? 'text-dim' : 'text-signal'}>
                      {STATE[a.state]}
                      {a.firstSentAt ? ` — ${dateFr(a.firstSentAt)}` : a.nextAt ? ` — prévue ${dateFr(a.nextAt)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-medium">Erreurs</h3>
            {r.errors.length === 0 ? (
              <p className="text-sm text-dim">Aucune erreur sur la période.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {r.errors.map((e) => (
                  <li key={`${e.key}-${e.code}`}>
                    ✕ {e.key} — code <code>{e.code}</code> × {e.count}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-medium">Permissions</h3>
            {r.permissions.length === 0 ? (
              <p className="text-sm text-dim">Aucun problème de permission détecté.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {r.permissions.map((p, i) => (
                  <li key={`${p.code}-${i}`} className={p.severity === 'critical' ? 'text-signal' : 'text-gold'}>
                    {p.severity === 'critical' ? '✕' : '▲'} {p.message}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-medium">Corrections autonomes</h3>
            <p className="text-sm text-dim">
              Niveau {r.autonomy.level}
              {r.autonomy.emergencyStop ? ' — ARRÊT D’URGENCE ACTIF' : ''}
              {r.autonomy.suspended ? ' — automatisations suspendues' : ''} — surveillance {r.autonomy.watching ? 'active' : 'désactivée'}
              {r.autonomy.lastWatchAt ? ` (dernier passage ${dateFr(r.autonomy.lastWatchAt)})` : ''} — {r.autonomy.openFindings} constat(s)
              ouvert(s).
            </p>
            {r.autonomy.corrections.length === 0 ? (
              <p className="text-sm text-dim">Aucune correction automatique sur la période.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {r.autonomy.corrections.map((c, i) => (
                  <li key={`${c.at}-${i}`}>
                    {dateFr(c.at)} — {c.summary}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-medium">Prochaines étapes</h3>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
              {r.nextSteps.length === 0 ? <li>Rien à faire.</li> : r.nextSteps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button className="btn" onClick={() => void copy()}>
              <Icon name="scroll" className="size-4" /> Copier le rapport
            </button>
            <span role="status" className="text-sm text-ok">
              {copied ? 'Rapport copié.' : ''}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------- checklist
export interface ChecklistAuto {
  botConnected: boolean;
  analysed: boolean;
  installed: boolean;
  watchEnabled: boolean;
  noPermissionIssue: boolean;
  reportVerdict: OperationsReport['verdict'] | null;
}

interface Item {
  id: string;
  label: string;
  hint: string;
  /** Vérifié par le site (jamais cochable à la main) ; absent = case manuelle. */
  auto?: (a: ChecklistAuto) => boolean;
  link?: { href: string; label: string };
}
const SECTIONS: { id: string; title: string; items: Item[] }[] = [
  {
    id: 'avant',
    title: 'Avant de commencer',
    items: [
      {
        id: 'sauvegarde',
        label: 'J’ai fait un contrôle sans modification, puis ma sauvegarde est créée',
        hint: 'Windows : mettre-a-jour.cmd -VerifierSeulement (lecture seule), puis la mise à jour crée la sauvegarde avant toute chose.',
      },
      {
        id: 'bot',
        label: 'Le bot El Zobbot est connecté',
        hint: 'Vérifié automatiquement par le signal de vie du bot.',
        auto: (a) => a.botConnected,
        link: { href: '/admin/sante', label: 'Santé' },
      },
      {
        id: 'versions',
        label: 'Le site et le bot sont à la même version',
        hint: 'Après une mise à jour, redémarrez le bot : la page Santé affiche les deux versions.',
        link: { href: '/admin/sante', label: 'Santé' },
      },
      {
        id: 'ecritures',
        label: 'J’ai autorisé les écritures du gestionnaire de serveur (interrupteur fermé par défaut)',
        hint: 'Sans cette autorisation, aucun salon ne peut être créé.',
        link: { href: '/admin/serveur', label: 'Gestionnaire de serveur' },
      },
    ],
  },
  {
    id: 'installation',
    title: 'Installation',
    items: [
      { id: 'analyse', label: 'J’ai analysé mon serveur (lecture seule)', hint: 'Étape 2 du parcours.', auto: (a) => a.analysed },
      {
        id: 'plan',
        label: 'J’ai relu les salons et les aperçus des publications avant de valider',
        hint: 'Étapes 3 à 5 : rien n’est écrit tant que vous n’avez pas cliqué sur « Installer ».',
      },
      { id: 'installe', label: 'Le premier groupe est installé', hint: 'Étape 6, groupe par groupe.', auto: (a) => a.installed },
      {
        id: 'salons',
        label: 'J’ai ouvert Discord et vérifié que les salons créés sont bien réservés (ou publics) comme prévu',
        hint: 'Les salons financiers et techniques doivent être invisibles pour les membres ordinaires.',
      },
      {
        id: 'perms',
        label: 'Les permissions du bot sont conformes',
        hint: 'Vérifié automatiquement : droits du bot sur chaque salon utilisé.',
        auto: (a) => a.noPermissionIssue,
      },
    ],
  },
  {
    id: 'apres',
    title: 'Après l’installation',
    items: [
      {
        id: 'publication',
        label: 'J’ai reçu une première publication dans le bon salon',
        hint: 'Utilisez « Exécuter maintenant » sur une carte si vous ne voulez pas attendre l’échéance.',
        link: { href: '/admin/automatisation', label: 'Automatisation' },
      },
      {
        id: 'rapport',
        label: 'Le rapport de fonctionnement ne signale aucun problème',
        hint: 'Générez le rapport ci-dessus ; vérifié automatiquement.',
        auto: (a) => a.reportVerdict === 'ok',
      },
      { id: 'surveillance', label: 'La surveillance permanente est activée', hint: 'Étape 8 du parcours.', auto: (a) => a.watchEnabled },
      {
        id: 'urgence',
        label: 'J’ai testé l’interrupteur d’arrêt d’urgence (puis levé)',
        hint: 'Il arrête toute action automatique du bot ; réversible en un clic.',
      },
      {
        id: 'vague',
        label: 'J’ai attendu la durée d’observation avant d’activer le groupe suivant',
        hint: 'Environ 24 à 72 h selon le groupe : le temps de voir si le rythme convient au clan.',
      },
    ],
  },
];

const STORE = 'robrun.golive.v1';

export function GoLiveChecklist({ auto }: { auto: ChecklistAuto }) {
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique du navigateur au montage
      if (raw) setManual(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      /* stockage indisponible : la liste fonctionne sans mémoire */
    }
    setReady(true);
  }, []);
  function set(id: string, v: boolean) {
    const next = { ...manual, [id]: v };
    setManual(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      /* ignoré */
    }
  }
  const all = SECTIONS.flatMap((s) => s.items);
  const isDone = (it: Item) => (it.auto ? it.auto(auto) : manual[it.id] === true);
  const done = all.filter(isDone).length;
  return (
    <section aria-labelledby="ap-golive" className="card space-y-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="ap-golive" className="font-display text-lg font-medium">
            Checklist de mise en service réelle
          </h2>
          <p className="text-sm text-dim">
            Les lignes « vérifié automatiquement » se cochent toutes seules ; les autres sont à cocher par vous (mémorisées dans ce
            navigateur seulement, jamais envoyées).
          </p>
        </div>
        <p className="text-sm" aria-live="polite">
          <strong>{ready ? done : '…'}</strong> / {all.length} points validés
        </p>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-label="Avancement de la mise en service"
        aria-valuemin={0}
        aria-valuemax={all.length}
        aria-valuenow={ready ? done : 0}
      >
        <div className="h-full bg-ok" style={{ width: `${ready ? Math.round((done / all.length) * 100) : 0}%` }} />
      </div>
      {SECTIONS.map((section) => (
        <fieldset key={section.id} className="space-y-1">
          <legend className="font-medium">{section.title}</legend>
          {section.items.map((it) => {
            const ok = isDone(it);
            return (
              <div key={it.id} className="flex items-start gap-3 rounded-lg px-1 py-1.5">
                {it.auto ? (
                  <span
                    className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded border text-xs ${ok ? 'border-ok text-ok' : 'border-line text-dim'}`}
                    aria-hidden="true"
                  >
                    {ok ? '✓' : ''}
                  </span>
                ) : (
                  <input
                    id={`gl-${it.id}`}
                    type="checkbox"
                    className="mt-1 size-5 shrink-0"
                    checked={ok}
                    onChange={(e) => set(it.id, e.target.checked)}
                  />
                )}
                <div className="min-w-0 text-sm">
                  {it.auto ? (
                    <p className={ok ? 'font-medium' : ''}>
                      {it.label}
                      <span className="sr-only">{ok ? ' — validé' : ' — pas encore validé'}</span>
                      <span className="chip ml-2">vérifié automatiquement</span>
                    </p>
                  ) : (
                    <label htmlFor={`gl-${it.id}`} className="cursor-pointer font-medium">
                      {it.label}
                    </label>
                  )}
                  <p className="text-xs text-dim">
                    {it.hint}
                    {it.link && (
                      <>
                        {' '}
                        <a className="underline" href={it.link.href}>
                          {it.link.label}
                        </a>
                      </>
                    )}
                  </p>
                </div>
              </div>
            );
          })}
        </fieldset>
      ))}
      {done === all.length && (
        <p role="status" className="text-sm text-ok">
          ✓ Mise en service terminée : votre SMART AUTOPILOT est en fonctionnement réel.
        </p>
      )}
      <button
        className="btn"
        onClick={() => {
          setManual({});
          try {
            localStorage.removeItem(STORE);
          } catch {
            /* ignoré */
          }
        }}
      >
        Réinitialiser mes cases
      </button>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------------------ recette réelle guidée
interface Step {
  id: string;
  label: string;
  how: string;
  link?: { href: string; label: string };
}
const RECIPE: { id: string; title: string; steps: Step[] }[] = [
  {
    id: 'analyse',
    title: '1. SMART AUTOPILOT',
    steps: [
      {
        id: 'a1',
        label: 'Analyser mon serveur',
        how: 'Bouton « Analyser mon serveur » ci-dessus : rien n’est écrit sur Discord. Les salons et catégories déjà présents doivent être reconnus.',
      },
      {
        id: 'a2',
        label: 'Relire les salons proposés',
        how: 'Vérifiez que les salons existants sont réutilisés et que seuls les manquants sont proposés à la création.',
      },
      {
        id: 'a3',
        label: 'Créer UN salon manquant après validation',
        how: 'Ouvrez d’abord l’interrupteur d’écriture du gestionnaire, validez le plan, installez le premier groupe seulement. Contrôlez dans Discord.',
        link: { href: '/admin/serveur', label: 'Gestionnaire de serveur' },
      },
      {
        id: 'a4',
        label: 'Suspendre toutes les automatisations puis restaurer',
        how: 'Bouton « Suspendre toutes les automatisations », puis restaurez la configuration précédente depuis la liste des sauvegardes.',
      },
      {
        id: 'a5',
        label: 'Arrêt d’urgence : l’activer puis le lever',
        how: 'Dans « Interrupteur d’urgence » : le bot cesse toute action automatique, la détection continue.',
      },
    ],
  },
  {
    id: 'auto',
    title: '2. Automatisations',
    steps: [
      {
        id: 'b1',
        label: 'Tester une carte (valeurs fictives)',
        how: 'Le bouton « Tester » n’utilise que des valeurs fictives, sans mention.',
        link: { href: '/admin/automatisation', label: 'Automatisation' },
      },
      {
        id: 'b2',
        label: 'Modifier un message, une couleur et un horaire',
        how: 'Dans la carte (réglages avancés) ou l’atelier de messages ; l’aperçu doit refléter le changement.',
        link: { href: '/admin/automatisation/studio', label: 'Atelier de messages' },
      },
      {
        id: 'b3',
        label: 'Exécuter maintenant UNE automatisation',
        how: 'Dans un salon de test réservé : le message réel arrive, la programmation n’est pas modifiée.',
      },
      { id: 'b4', label: 'Lire le rapport de fonctionnement', how: 'Le rapport doit citer cette première publication et aucune erreur.' },
    ],
  },
  {
    id: 'center',
    title: '3. Discord Control Center',
    steps: [
      {
        id: 'c1',
        label: 'Envoyer un message texte ordinaire (sans aperçu)',
        how: 'Choisissez un salon de test, écrivez, cliquez « Envoyer comme El Zobbot » : aucun aperçu n’est obligatoire.',
        link: { href: '/admin/discord', label: 'Discord Control Center' },
      },
      { id: 'c2', label: 'Répondre à un message', how: 'Bouton « Répondre » sur un message : la réponse est liée au message d’origine.' },
      { id: 'c3', label: 'Envoyer une image', how: 'Glissez une image PNG/JPEG/WebP (≤ 8 Mo) dans le compositeur, puis envoyez.' },
      {
        id: 'c4',
        label: 'Utiliser un émoji personnalisé du serveur',
        how: 'Sélecteur d’émojis du compositeur : l’émoji s’affiche dans Discord (s’il n’est pas réservé à un rôle).',
      },
      {
        id: 'c5',
        label: 'Créer et envoyer un embed',
        how: 'Ajoutez un embed (titre, description, couleur), vérifiez l’aperçu facultatif puis envoyez.',
      },
      {
        id: 'c6',
        label: 'Modifier puis supprimer MON message',
        how: 'Seuls les messages d’El Zobbot sont modifiables ; la suppression demande une confirmation.',
      },
    ],
  },
  {
    id: 'bot',
    title: '4. Bot et sécurité',
    steps: [
      { id: 'd1', label: '/aide dans Discord', how: 'La liste de commandes doit correspondre à vos droits.' },
      {
        id: 'd2',
        label: 'Un compte sans droit ne voit pas l’administration',
        how: 'Avec un compte membre ordinaire : /admin/autopilot et /admin/discord répondent « accès refusé ».',
      },
      {
        id: 'd3',
        label: 'Page Santé verte',
        how: 'Site et bot à la même version, aucune alerte critique.',
        link: { href: '/admin/sante', label: 'Santé' },
      },
    ],
  },
];
const RECIPE_STORE = 'robrun.recette.v1';

export function RealRecipe() {
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECIPE_STORE);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique du navigateur au montage
      if (raw) setDone(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      /* stockage indisponible */
    }
    setReady(true);
  }, []);
  const toggle = (id: string, v: boolean) => {
    const next = { ...done, [id]: v };
    setDone(next);
    try {
      localStorage.setItem(RECIPE_STORE, JSON.stringify(next));
    } catch {
      /* ignoré */
    }
  };
  const all = RECIPE.flatMap((g) => g.steps);
  const n = all.filter((x) => done[x.id]).length;
  return (
    <section aria-labelledby="ap-recipe" className="card space-y-4 p-4">
      <div>
        <h2 id="ap-recipe" className="font-display text-lg font-medium">
          Recette réelle guidée
        </h2>
        <p className="text-sm text-dim">
          Chaque fonctionnalité à vérifier une fois sur votre vrai serveur, dans l’ordre, <strong>dans un salon de test</strong>. Aucun code
          à modifier ; vos coches restent dans ce navigateur. {ready ? n : '…'} / {all.length} vérifiées.
        </p>
      </div>
      {RECIPE.map((g) => (
        <fieldset key={g.id} className="space-y-1">
          <legend className="font-medium">{g.title}</legend>
          {g.steps.map((st) => (
            <div key={st.id} className="flex items-start gap-3 py-1.5">
              <input
                id={`rc-${st.id}`}
                type="checkbox"
                className="mt-1 size-5 shrink-0"
                checked={done[st.id] === true}
                onChange={(e) => toggle(st.id, e.target.checked)}
              />
              <div className="min-w-0 text-sm">
                <label htmlFor={`rc-${st.id}`} className="cursor-pointer font-medium">
                  {st.label}
                </label>
                <p className="text-xs text-dim">
                  {st.how}
                  {st.link && (
                    <>
                      {' '}
                      <a className="underline" href={st.link.href}>
                        {st.link.label}
                      </a>
                    </>
                  )}
                </p>
              </div>
            </div>
          ))}
        </fieldset>
      ))}
      <p className="text-xs text-dim">
        Un point qui échoue : notez le message exact affiché par le site et copiez le rapport de fonctionnement ; rien n’est à modifier dans
        le code.
      </p>
    </section>
  );
}
