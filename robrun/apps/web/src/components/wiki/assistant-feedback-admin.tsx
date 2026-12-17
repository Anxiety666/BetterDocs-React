'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { ErrorBox, Loading } from '../ui/states';

interface Item {
  id: string;
  question: string;
  answerTitle: string;
  answerText: string;
  slugs: string[];
  reason: string;
  comment: string | null;
  createdAt: string;
}
interface Insights {
  days: number;
  reported: number;
  useful: number;
  topReportedSources: { slug: string; reported: number; useful: number }[];
  topUnansweredQuestions: { question: string; count: number }[];
  priorities: string[];
  note: string;
}
const REASONS: Record<string, string> = {
  WRONG: 'Information incorrecte',
  OUTDATED: 'Information périmée',
  INCOMPLETE: 'Réponse incomplète',
  OTHER: 'Autre',
};

/** Réponses de ZOBIUM INTELLIGENCE signalées par les membres (droit « modifier l'encyclopédie » côté serveur). Aucun nom de membre n'est affiché. */
export function AssistantFeedbackAdmin({ csrfToken }: { csrfToken: string }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [insights, setInsights] = useState<Insights | null>(null);

  const load = useCallback(async () => {
    const ins = await api<Insights>('/api/admin/assistant/insights', csrfToken);
    if (ins.ok) setInsights(ins.data);
    const r = await api<{ items: Item[] }>('/api/admin/assistant/feedback', csrfToken);
    if (r.ok) {
      setItems(r.data.items);
      setError(null);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial (même convention que wiki-admin)
    void load();
  }, [load]);

  const handle = async (id: string) => {
    setBusy(id);
    const r = await api<{ ok: true }>(`/api/admin/assistant/feedback/${id}`, csrfToken, { method: 'POST' });
    setBusy(null);
    if (r.ok) await load();
    else setError(r.message);
  };

  return (
    <section aria-labelledby="zi-feedback" className="mt-8 space-y-3">
      <h2 id="zi-feedback" className="text-lg font-medium">
        Réponses signalées de ZOBIUM INTELLIGENCE
      </h2>
      <p className="text-sm text-fg-muted">
        Corrigez la fiche concernée dans la liste ci-dessus, puis marquez le signalement comme traité.
      </p>
      {insights ? (
        <div className="card space-y-2 p-4" aria-label="Priorités d’amélioration">
          <h3 className="text-sm font-medium">Priorités d’amélioration ({insights.days} derniers jours)</h3>
          <p className="text-sm text-fg-muted">
            {insights.useful} réponse(s) jugée(s) utile(s) · {insights.reported} signalement(s). {insights.note}
          </p>
          {insights.priorities.length === 0 ? (
            <p className="text-sm text-fg-muted">Aucune piste prioritaire pour l’instant.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {insights.priorities.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      {error ? <ErrorBox message={error} /> : null}
      {items === null && !error ? <Loading /> : null}
      {items?.length === 0 ? <p className="text-sm text-fg-muted">Aucun signalement en attente.</p> : null}
      <ul className="space-y-3">
        {(items ?? []).map((it) => (
          <li key={it.id} className="card p-4">
            <p className="text-sm font-medium">{it.question}</p>
            <p className="mt-1 text-xs text-fg-muted">
              {REASONS[it.reason] ?? it.reason} · {new Date(it.createdAt).toLocaleString('fr-FR')}
            </p>
            <p className="mt-2 text-sm">
              <span className="font-medium">{it.answerTitle}</span> — {it.answerText.slice(0, 280)}
              {it.answerText.length > 280 ? '…' : ''}
            </p>
            {it.comment ? <p className="mt-2 text-sm">Commentaire : {it.comment}</p> : null}
            {it.slugs.length > 0 ? <p className="mt-2 text-xs text-fg-muted">Fiches citées : {it.slugs.join(', ')}</p> : null}
            <button className="btn mt-3" type="button" disabled={busy === it.id} onClick={() => void handle(it.id)}>
              Marquer comme traité
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
