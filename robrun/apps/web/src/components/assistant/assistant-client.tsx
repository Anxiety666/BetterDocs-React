'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Answer, AssistantContext, ConversationSummary, StoredMessage } from '@robrun/core';
import { api } from '@/lib/client-api';
import { Icon } from '../icons';
import { GameIcon } from '../ui/game-icon';
import { GameImageThumb } from '../assets/game-images';
import { KIND_ICON } from '@/lib/game-icons';
import { useFeedback } from '../feedback';
import { ErrorBox, Loading } from '../ui/states';

/**
 * Interface de ZOBIUM INTELLIGENCE. Le moteur est un assistant À RÈGLES (aucun modèle de langage) : le bandeau le dit en permanence.
 * Historique enregistré seulement si le membre l'accepte ; sinon le contexte (budget, joueurs…) reste ici, en mémoire du navigateur.
 */
interface Props {
  csrf: string;
  initialConversations: ConversationSummary[];
  initialSaveHistory: boolean;
  suggestions: string[];
  engineLabel: string;
  canReview: boolean;
  /** Droit `events.create` : affiche « Préparer une opération » (formulaire prérempli, rien n'est enregistré). */
  canPrepareOperation?: boolean;
}
interface Turn {
  id: string;
  question: string;
  answer: Answer | null;
  error?: string;
  pending?: boolean;
}

const tone: Record<string, string> = {
  OFFICIAL: 'border-ok/50 text-ok',
  MULTI_SOURCE: 'border-ok/50 text-ok',
  COMMUNITY_TESTED: 'border-gold/50 text-gold',
  TO_CONFIRM: 'border-line-strong text-dim',
  OUTDATED: 'border-signal/60 text-signal',
};
const CONF: Record<string, string> = {
  HIGH: 'Confiance élevée : données recoupées',
  MEDIUM: 'Confiance moyenne : une partie des données est à confirmer',
  LOW: 'Confiance faible : vérifiez en jeu',
};
const ROUTE_LABEL: Record<string, string> = {
  deterministic: 'Réponse directe',
  document_search: 'Recherche dans les fiches',
  calculator: 'Calcul',
  semantic: 'Recherche par le sens',
  llm: 'Rédigée avec un modèle de langage',
  clarify: 'Précision demandée',
  memory: 'Préférence retenue',
};
const TOOL_LINK: Record<string, { href: string; label: string }> = {
  cost: { href: '/strategie?onglet=rentabilite', label: 'Ouvrir la rentabilité dans STRATEGY' },
  loadout: { href: '/strategie?onglet=equipement', label: 'Ouvrir l’équipement dans STRATEGY' },
  composition: { href: '/strategie', label: 'Ouvrir STRATEGY' },
  academy: { href: '/academie', label: 'Ouvrir l’Académie' },
};
const LEVEL_FR: Record<string, string> = { BEGINNER: 'débutant', INTERMEDIATE: 'intermédiaire', EXPERT: 'expert' };
interface MemoryState {
  memoryOn: boolean;
  aiPrefs: boolean;
  discordSync: boolean;
  memory: { budget?: number; players?: number; experience?: string; goals?: string[]; equipment?: string[] };
}
const REASONS: [string, string][] = [
  ['WRONG', 'Information incorrecte'],
  ['OUTDATED', 'Information périmée'],
  ['INCOMPLETE', 'Réponse incomplète'],
  ['OTHER', 'Autre'],
];

function answerToText(q: string, a: Answer): string {
  const viaModel = a.route === 'llm' && !a.llm?.simulated;
  const out = [`Question : ${q}`, '', a.title, a.summary];
  for (const s of a.sections) out.push('', s.heading, ...s.lines.map((l) => `- ${l}`));
  for (const t of a.tables) {
    out.push('', t.caption, t.columns.join(' | '), ...t.rows.map((r) => r.cells.join(' | ')));
  }
  if (a.assumptions.length) out.push('', 'Hypothèses', ...a.assumptions.map((l) => `- ${l}`));
  if (a.warnings.length) out.push('', 'À vérifier', ...a.warnings.map((l) => `- ${l}`));
  if (a.sources.length) out.push('', 'Sources', ...a.sources.map((s) => `- ${s.title} (${s.reliabilityLabel})`));
  out.push(
    '',
    viaModel
      ? 'Réponse de ZOBIUM INTELLIGENCE (assistant à règles, rédigée avec un modèle de langage).'
      : 'Réponse de ZOBIUM INTELLIGENCE (assistant à règles, sans modèle de langage).',
  );
  return out.join('\n');
}

export function AssistantClient({
  csrf,
  initialConversations,
  initialSaveHistory,
  suggestions,
  engineLabel,
  canReview,
  canPrepareOperation = false,
}: Props) {
  const fb = useFeedback();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [ctx, setCtx] = useState<AssistantContext>({});
  const [history, setHistory] = useState(initialConversations);
  const [save, setSave] = useState(initialSaveHistory);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  // Lien « question d'exemple » (?q=…) : la question est seulement pré-saisie, jamais envoyée sans clic.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (q) setInput(q.slice(0, 500));
  }, []);
  const [loadingConv, setLoadingConv] = useState(false);
  const [mem, setMem] = useState<MemoryState | null>(null);
  const [filter, setFilter] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [reporting, setReporting] = useState<{ turn: Turn; messageId?: string } | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    // Pas de défilement tant qu’il n’y a aucun échange : le titre et les suggestions restent visibles à l’ouverture.
    // La réponse se lit depuis son début (une réponse longue ne doit pas s’ouvrir sur ses dernières lignes).
    if (turns.length === 0) return;
    const last = turns[turns.length - 1]!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(`turn-${last.id}`)?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }, [turns]);

  useEffect(() => {
    void api<{ memory: MemoryState }>('/api/assistant/memory', csrf).then((r) => {
      if (r.ok) setMem(r.data.memory);
    });
  }, [csrf]);

  async function saveMem(patch: Partial<Pick<MemoryState, 'memoryOn' | 'aiPrefs' | 'discordSync'>>) {
    const r = await api<{ memory: MemoryState }>('/api/assistant/memory', csrf, { method: 'PUT', json: patch });
    if (!r.ok) return fb.error(r.message);
    setMem(r.data.memory);
    fb.success('Réglage enregistré.');
  }
  async function forgetMem() {
    if (
      !(await fb.confirm({
        title: 'Oublier mes préférences',
        message: 'Le budget, le nombre de joueurs, le niveau et l’équipement retenus seront effacés (conversations conservées).',
        confirmLabel: 'Oublier',
        danger: true,
      }))
    )
      return;
    const r = await api('/api/assistant/memory', csrf, { method: 'DELETE' });
    if (!r.ok) return fb.error(r.message);
    setMem((m) => (m ? { ...m, memory: {} } : m));
    setCtx({});
    fb.success('Préférences effacées.');
  }

  const reloadHistory = useCallback(async () => {
    const r = await api<{ conversations: ConversationSummary[]; saveHistory: boolean }>('/api/assistant/conversations', csrf);
    if (r.ok) {
      setHistory(r.data.conversations);
      setSave(r.data.saveHistory);
    }
  }, [csrf]);

  async function ask(question: string) {
    const q = question.trim();
    if (q.length < 2 || busy) return;
    const id = `t${++seq.current}`;
    setBusy(true);
    setInput('');
    setTurns((t) => [...t, { id, question: q, answer: null, pending: true }]);
    const r = await api<{ conversationId: string | null; answer: Answer; saved: boolean }>('/api/assistant/ask', csrf, {
      method: 'POST',
      json: { question: q, conversationId: convId, context: convId ? undefined : ctx },
    });
    setBusy(false);
    if (!r.ok) {
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, pending: false, error: r.message } : x)));
      return;
    }
    setTurns((t) => t.map((x) => (x.id === id ? { ...x, pending: false, answer: r.data.answer } : x)));
    setCtx(r.data.answer.context);
    if (r.data.conversationId) {
      setConvId(r.data.conversationId);
      void reloadHistory();
    }
  }

  function newConversation() {
    setTurns([]);
    setConvId(null);
    setCtx({});
    setInput('');
    setShowHistory(false);
  }

  async function openConversation(id: string) {
    setLoadingConv(true);
    const r = await api<{ conversation: { id: string; messages: StoredMessage[] } }>(`/api/assistant/conversations/${id}`, csrf);
    setLoadingConv(false);
    if (!r.ok) return fb.error(r.message);
    const out: Turn[] = [];
    let last: AssistantContext = {};
    for (let i = 0; i < r.data.conversation.messages.length; i += 2) {
      const u = r.data.conversation.messages[i];
      const a = r.data.conversation.messages[i + 1];
      if (u && a?.answer) {
        out.push({ id: a.id, question: u.text, answer: a.answer });
        last = a.answer.context;
      }
    }
    setTurns(out);
    setConvId(id);
    setCtx(last);
    setShowHistory(false);
  }

  async function renameConv(id: string, title: string) {
    const r = await api(`/api/assistant/conversations/${id}`, csrf, { method: 'PATCH', json: { title } });
    if (!r.ok) return fb.error(r.message);
    setRenaming(null);
    void reloadHistory();
  }

  async function removeConversation(id: string) {
    if (
      !(await fb.confirm({
        title: 'Supprimer la conversation',
        message: 'Cette conversation sera définitivement supprimée.',
        confirmLabel: 'Supprimer',
        danger: true,
      }))
    )
      return;
    const r = await api(`/api/assistant/conversations/${id}`, csrf, { method: 'DELETE' });
    if (!r.ok) return fb.error(r.message);
    if (id === convId) newConversation();
    void reloadHistory();
    fb.success('Conversation supprimée.');
  }

  async function removeAll() {
    if (
      !(await fb.confirm({
        title: 'Supprimer tout l’historique',
        message: 'Toutes vos conversations avec l’assistant seront définitivement supprimées.',
        confirmLabel: 'Tout supprimer',
        danger: true,
      }))
    )
      return;
    const r = await api('/api/assistant/conversations', csrf, { method: 'DELETE' });
    if (!r.ok) return fb.error(r.message);
    newConversation();
    void reloadHistory();
    fb.success('Historique supprimé.');
  }

  async function toggleSave(v: boolean) {
    const r = await api('/api/assistant/preference', csrf, { method: 'PUT', json: { saveHistory: v } });
    if (!r.ok) return fb.error(r.message);
    setSave(v);
    fb.success(v ? 'Historique activé (conservé 90 jours).' : 'Historique désactivé : vos prochaines questions ne sont pas enregistrées.');
  }

  async function copy(t: Turn) {
    if (!t.answer) return;
    try {
      await navigator.clipboard.writeText(answerToText(t.question, t.answer));
      fb.success('Réponse copiée.');
    } catch {
      fb.error('Copie impossible : autorisez l’accès au presse-papiers.');
    }
  }

  async function sendUseful(turn: Turn) {
    const a = turn.answer;
    if (!a) return;
    const r = await api('/api/assistant/feedback', csrf, {
      method: 'POST',
      json: {
        reason: 'USEFUL',
        question: turn.question,
        answerTitle: a.title,
        slugs: a.sources.map((s) => s.slug).slice(0, 10),
      },
    });
    if (!r.ok) return fb.error(r.message);
    fb.success('Merci : votre retour aide à repérer les bonnes réponses.');
  }

  async function sendReport(reason: string, comment: string) {
    if (!reporting?.turn.answer) return;
    const { turn } = reporting;
    const a = turn.answer;
    if (!a) return;
    const r = await api('/api/assistant/feedback', csrf, {
      method: 'POST',
      json: {
        reason,
        comment: comment.trim() || null,
        ...(reporting.messageId
          ? { messageId: reporting.messageId }
          : {
              question: turn.question,
              answerTitle: a.title,
              answerText: a.summary.slice(0, 1500),
              slugs: a.sources.map((s) => s.slug).slice(0, 10),
            }),
      },
    });
    if (!r.ok) return fb.error(r.message);
    setReporting(null);
    fb.success('Merci : le signalement sera relu par les éditeurs de l’encyclopédie.');
  }

  const empty = turns.length === 0;
  const note = (
    <p className="mb-4 rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-dim">
      <Icon name="info" className="mr-1 inline size-3.5 align-text-bottom" />
      {engineLabel} Les réponses peuvent contenir des erreurs : vérifiez en jeu les données marquées « à confirmer ».
    </p>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section aria-label="Conversation" className="flex min-h-[60vh] min-w-0 flex-col">
        {!empty && note}

        <div className="flex-1 space-y-6 pb-4" aria-live="polite">
          {empty && (
            <div className="space-y-5 py-2">
              <h2 className="display text-2xl sm:text-3xl">Que voulez-vous savoir ?</h2>
              <p className="text-sm text-dim">
                L’assistant croise les fiches de l’encyclopédie et cite ses sources. Donnez votre budget, le nombre de joueurs ou votre
                niveau : il les garde en mémoire pour vos questions suivantes.
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {suggestions.map((s, i) => (
                  <li key={s} className={i >= 4 ? 'hidden sm:block' : undefined}>
                    <button
                      type="button"
                      className="chip chip-u !min-h-12 !w-full !justify-start !whitespace-normal !rounded-xl !px-4 !py-2 text-left text-sm transition-transform hover:-translate-y-0.5"
                      onClick={() => void ask(s)}
                      disabled={busy}
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
              {note}
            </div>
          )}
          {loadingConv && <Loading label="Chargement de la conversation…" />}
          {turns.map((t) => (
            <TurnView
              key={t.id}
              turn={t}
              onFollowUp={(q) => void ask(q)}
              onCopy={() => void copy(t)}
              onReport={() => setReporting({ turn: t })}
              onUseful={() => void sendUseful(t)}
              canPrepareOperation={canPrepareOperation}
              onRetry={() => {
                setTurns((all) => all.filter((x) => x.id !== t.id));
                void ask(t.question);
              }}
              disabled={busy}
            />
          ))}
        </div>

        {/* Barre de saisie : fond OPAQUE avec dégradé, pour que le texte qui défile dessous ne soit jamais lisible à travers. */}
        <div className="composer-dock sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 mt-2 px-4 pb-1 pt-3 sm:pb-2 sm:pt-6 sm:-mx-8 sm:px-8 lg:bottom-0 lg:mx-0 lg:px-0">
          <form
            className="flex items-end gap-2 rounded-2xl bg-panel-2 p-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_0_0_1px_rgb(255_255_255/0.05)]"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
          >
            <label htmlFor="assistant-input" className="sr-only">
              Votre question
            </label>
            <textarea
              id="assistant-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              rows={1}
              enterKeyHint="send"
              autoCapitalize="sentences"
              maxLength={400}
              placeholder="Posez votre question"
              className="field max-h-28 min-h-11 flex-1 resize-none field-sizing-content sm:min-h-12"
            />
            <button
              type="submit"
              className="btn btn-primary min-h-11 sm:min-h-12"
              disabled={busy || input.trim().length < 2}
              title={input.trim().length < 2 ? 'Écrivez au moins 2 caractères pour envoyer' : undefined}
            >
              {busy ? 'Recherche…' : 'Envoyer'}
            </button>
          </form>
        </div>
      </section>

      <aside aria-label="Historique et réglages" className="space-y-4">
        <button type="button" className="btn w-full min-h-11" onClick={newConversation}>
          Nouvelle conversation
        </button>
        <button
          type="button"
          className="btn w-full min-h-11 lg:hidden"
          aria-expanded={showHistory}
          onClick={() => setShowHistory((v) => !v)}
        >
          {showHistory ? 'Masquer l’historique' : `Historique (${history.length})`}
        </button>
        <div className={`${showHistory ? 'block' : 'hidden'} space-y-4 lg:block`}>
          <div className="card space-y-3 p-4">
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input type="checkbox" className="mt-1 size-4" checked={save} onChange={(e) => void toggleSave(e.target.checked)} />
              <span>
                Enregistrer mon historique
                <span className="block text-xs text-muted">Privé, visible de vous seul, supprimé après 90 jours d’inactivité.</span>
              </span>
            </label>
            {!save && (
              <p className="text-xs text-muted">Historique désactivé : rien n’est enregistré ; le contexte reste dans cette page.</p>
            )}
          </div>
          <div className="card p-4">
            <h2 className="text-sm font-medium">Mes conversations</h2>
            {history.length > 4 && (
              <>
                <label htmlFor="history-filter" className="sr-only">
                  Rechercher dans mes conversations
                </label>
                <input
                  id="history-filter"
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Rechercher"
                  maxLength={60}
                  className="field mt-2 w-full"
                />
              </>
            )}
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-dim">Aucune conversation enregistrée.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {history
                  .filter((c) => !filter.trim() || c.title.toLowerCase().includes(filter.trim().toLowerCase()))
                  .map((c) =>
                    renaming?.id === c.id ? (
                      <li key={c.id}>
                        <form
                          className="flex items-center gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void renameConv(c.id, renaming.title);
                          }}
                        >
                          <label htmlFor={`rn-${c.id}`} className="sr-only">
                            Nouveau titre
                          </label>
                          <input
                            id={`rn-${c.id}`}
                            autoFocus
                            value={renaming.title}
                            maxLength={80}
                            onChange={(e) => setRenaming({ id: c.id, title: e.target.value })}
                            onKeyDown={(e) => e.code === 'Escape' && setRenaming(null)}
                            className="field min-h-11 flex-1 lg:min-h-9"
                          />
                          <button type="submit" className="btn btn-primary min-h-11 !px-3 lg:min-h-9" disabled={!renaming.title.trim()}>
                            OK
                          </button>
                        </form>
                      </li>
                    ) : (
                      <li key={c.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openConversation(c.id)}
                          aria-current={c.id === convId ? 'true' : undefined}
                          className={`min-h-11 flex-1 truncate rounded px-2 text-left text-sm lg:min-h-9 ${c.id === convId ? 'bg-panel-3 text-fg' : 'text-dim hover:text-fg'}`}
                          title={c.title}
                        >
                          {c.title}
                        </button>
                        <button
                          type="button"
                          className="btn min-h-11 !px-2 lg:min-h-9"
                          aria-label={`Renommer « ${c.title} »`}
                          onClick={() => setRenaming({ id: c.id, title: c.title })}
                        >
                          <Icon name="edit" className="size-4" />
                        </button>
                        <button
                          type="button"
                          className="btn min-h-11 !px-2 lg:min-h-9"
                          aria-label={`Supprimer « ${c.title} »`}
                          onClick={() => void removeConversation(c.id)}
                        >
                          <Icon name="archive" className="size-4" />
                        </button>
                      </li>
                    ),
                  )}
              </ul>
            )}
            {history.length > 0 && (
              <button type="button" className="btn btn-danger mt-3 w-full min-h-11 lg:min-h-9" onClick={() => void removeAll()}>
                Tout supprimer
              </button>
            )}
          </div>
          {mem && (
            <div className="card space-y-3 p-4" aria-label="Ma mémoire">
              <h2 className="text-sm font-medium">Ma mémoire</h2>
              <label className="flex min-h-11 items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 size-4"
                  checked={mem.memoryOn}
                  onChange={(e) => void saveMem({ memoryOn: e.target.checked })}
                />
                <span>
                  Retenir mes préférences de jeu
                  <span className="block text-xs text-muted">Budget, joueurs, niveau, équipement. Jamais le texte de vos questions.</span>
                </span>
              </label>
              {mem.memoryOn && (
                <>
                  <p className="text-xs text-dim" data-testid="memory-summary">
                    {[
                      mem.memory.budget ? `Budget ${mem.memory.budget.toLocaleString('fr-FR')} $` : null,
                      mem.memory.players ? `${mem.memory.players} joueur${mem.memory.players > 1 ? 's' : ''}` : null,
                      mem.memory.experience ? `Niveau ${LEVEL_FR[mem.memory.experience] ?? ''}` : null,
                      mem.memory.equipment?.length ? `${mem.memory.equipment.length} équipement(s)` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Rien de retenu pour l’instant.'}
                  </p>
                  <label className="flex min-h-11 items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1 size-4"
                      checked={mem.aiPrefs}
                      onChange={(e) => void saveMem({ aiPrefs: e.target.checked })}
                    />
                    <span>
                      Les joindre aux questions envoyées à un modèle
                      <span className="block text-xs text-muted">Désactivé par défaut. Jamais votre identité ni vos données de clan.</span>
                    </span>
                  </label>
                  <label className="flex min-h-11 items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1 size-4"
                      checked={mem.discordSync}
                      onChange={(e) => void saveMem({ discordSync: e.target.checked })}
                    />
                    <span>
                      Continuité avec Discord
                      <span className="block text-xs text-muted">Le bot peut relire ces préférences. Supprimée dès que vous décochez.</span>
                    </span>
                  </label>
                  <button type="button" className="btn w-full min-h-11 lg:min-h-9" onClick={() => void forgetMem()}>
                    Oublier mes préférences
                  </button>
                </>
              )}
            </div>
          )}
          <div className="ia-legend" role="group" aria-label="Comment lire une réponse">
            <p className="da-label">GRILLE DE LECTURE</p>
            <dl className="mt-2 space-y-2 text-sm">
              <div>
                <dt className="font-medium">Officiel</dt>
                <dd className="text-dim">Source de l’éditeur (aide du jeu, Steam).</dd>
              </div>
              <div>
                <dt className="font-medium">Recoupé</dt>
                <dd className="text-dim">Plusieurs sources indépendantes concordent.</dd>
              </div>
              <div>
                <dt className="font-medium">À confirmer</dt>
                <dd className="text-dim">Une seule source : vérifiez en jeu.</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-muted">Sans source fiable, la réponse dit « je ne sais pas » plutôt que d’inventer.</p>
          </div>
          {canReview && (
            <Link href="/admin/encyclopedie" className="btn w-full min-h-11 text-center">
              Relire les signalements
            </Link>
          )}
        </div>
      </aside>

      {reporting && <ReportDialog onClose={() => setReporting(null)} onSend={sendReport} />}
    </div>
  );
}

function TurnView({
  turn,
  onFollowUp,
  onCopy,
  onReport,
  onUseful,
  onRetry,
  canPrepareOperation,
  disabled,
}: {
  turn: Turn;
  onFollowUp: (q: string) => void;
  onCopy: () => void;
  onReport: () => void;
  onUseful: () => void;
  onRetry: () => void;
  canPrepareOperation: boolean;
  disabled: boolean;
}) {
  const fb = useFeedback();
  const a = turn.answer;
  // Présentation selon la nature de la réponse (d’après les données structurées existantes) :
  // comparaison = tableau d’abord ; réponse courte = texte seul, sans cadre de sections.
  const isComparison = !!a && a.tables.length > 0;
  const isShort = !!a && a.tables.length === 0 && a.sections.length === 0;
  return (
    <article id={`turn-${turn.id}`} className="scroll-mt-20 space-y-3">
      <div className="ml-auto max-w-[90%] sm:max-w-[75%]">
        <p className="mb-1 text-right text-xs text-muted">Vous</p>
        <div className="rounded-2xl rounded-br-sm border border-line bg-panel-3 px-4 py-2.5 text-[0.95rem] leading-relaxed">
          {turn.question}
        </div>
      </div>
      {turn.pending && (
        <div className="card space-y-3 p-5" role="status" aria-label="L’assistant consulte l’encyclopédie">
          <p className="text-xs text-muted">ZOBIUM INTELLIGENCE consulte l’encyclopédie…</p>
          <div className="space-y-2 motion-safe:animate-pulse" aria-hidden="true">
            <div className="h-4 w-2/3 rounded bg-white/[0.08]" />
            <div className="h-3 w-full rounded bg-white/[0.05]" />
            <div className="h-3 w-5/6 rounded bg-white/[0.05]" />
          </div>
        </div>
      )}
      {turn.error && (
        <div className="space-y-2">
          <ErrorBox message={turn.error} />
          <button type="button" className="btn min-h-11 lg:min-h-9" disabled={disabled} onClick={onRetry}>
            Réessayer la question
          </button>
        </div>
      )}
      {a && (
        <div className="card space-y-5 border-l-2 border-l-[var(--u,var(--color-signal))] p-4 sm:p-6" data-u="intel">
          <header className="max-w-[68ch]">
            <p className="text-xs text-muted">
              ZOBIUM INTELLIGENCE · {isComparison ? 'Comparaison' : isShort ? 'Réponse courte' : 'Explication'}
            </p>
            {(a.route ?? a.interpretedAs) && (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted" data-testid="answer-route">
                {a.route && (
                  <span className={`rounded border px-1.5 py-0.5 ${a.route === 'llm' ? 'border-gold/50 text-gold' : 'border-line'}`}>
                    {ROUTE_LABEL[a.route] ?? a.route}
                    {a.route === 'llm' && a.llm ? (a.llm.simulated ? ' (simulation, aucun vrai modèle)' : ` · ${a.llm.model}`) : ''}
                  </span>
                )}
                {a.interpretedAs && <span>J’ai compris : {a.interpretedAs}</span>}
              </p>
            )}
            <h3 className="display mt-1 text-xl leading-snug">{a.title}</h3>
            <p className="da-answer mt-3">{a.summary}</p>
          </header>

          {a.status === 'CLARIFY' && a.clarify && a.clarify.choices.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Réponses possibles">
              {a.clarify.choices.map((c) => (
                <li key={c}>
                  <button type="button" className="btn min-h-11 lg:min-h-9" disabled={disabled} onClick={() => onFollowUp(c)}>
                    {c}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {a.tables.map((t) => (
            <div key={t.caption}>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-fg">
                  {t.caption}
                  <span className="text-xs font-normal text-muted sm:hidden"> · tableau défilant</span>
                </p>
                <button
                  type="button"
                  className="min-h-11 rounded px-2 text-xs text-dim underline underline-offset-2 hover:text-fg lg:min-h-8"
                  onClick={() => {
                    const tsv = [t.columns.join('\t'), ...t.rows.map((r) => r.cells.join('\t'))].join('\n');
                    void navigator.clipboard.writeText(tsv).then(
                      () => fb.success('Tableau copié : collez-le dans un tableur.'),
                      () => fb.error('Copie impossible : autorisez l’accès au presse-papiers.'),
                    );
                  }}
                >
                  Copier le tableau
                </button>
              </div>
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-max text-left text-sm tabular-nums">
                  <thead className="bg-panel-3 text-xs text-dim">
                    <tr>
                      {t.columns.map((c, i) => (
                        <th
                          key={`${c}-${i}`}
                          scope="col"
                          className={`px-2 py-2 font-normal sm:px-3 ${i === 0 ? 'sticky left-0 bg-panel-3' : ''}`}
                        >
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {t.rows.map((r, i) => (
                      <tr key={`${r.slug ?? ''}-${i}`} className="border-t border-line">
                        {r.cells.map((c, j) =>
                          j === 0 ? (
                            <th key={j} scope="row" className="sticky left-0 bg-panel px-2 py-2 font-medium sm:px-3">
                              {r.slug ? (
                                <Link
                                  href={`/encyclopedie/${r.slug}`}
                                  className="underline decoration-line-strong underline-offset-2 hover:text-signal"
                                >
                                  {c}
                                </Link>
                              ) : (
                                c
                              )}
                            </th>
                          ) : (
                            <td key={j} className="px-3 py-2">
                              {c}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {a.warnings.length > 0 && (
            <div role="note" className="rounded-lg border border-signal/50 bg-signal/5 p-3 text-sm">
              <p className="font-medium text-signal">À vérifier</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-dim">
                {a.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {a.sections.map((s, si) => {
            const body = (
              <ul className="mt-2 max-w-[68ch] list-disc space-y-1.5 pl-5 text-[0.95rem] leading-relaxed text-dim marker:text-muted">
                {s.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            );
            return si < 3 || a.sections.length <= 4 ? (
              <section key={s.heading}>
                <h4 className="text-sm font-medium text-fg">{s.heading}</h4>
                {body}
              </section>
            ) : (
              <details key={s.heading} className="rounded-lg border border-line px-3">
                <summary className="py-3 cursor-pointer select-none text-sm font-medium">{s.heading}</summary>
                <div className="pb-3">{body}</div>
              </details>
            );
          })}

          {a.assumptions.length > 0 && (
            <details className="text-sm">
              <summary className="py-3 cursor-pointer select-none font-medium lg:py-1">
                Hypothèses et limites ({a.assumptions.length})
              </summary>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-dim">
                {a.assumptions.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </details>
          )}

          {a.sources.length > 0 && (
            <section>
              <h4 className="text-sm font-medium">Sources consultables dans l’encyclopédie</h4>
              {(() => {
                const uniq = a.sources.filter((x, i, all) => all.findIndex((o) => o.title === x.title) === i);
                const chip = (x: (typeof uniq)[number]) => (
                  <li key={x.slug}>
                    <Link
                      href={`/encyclopedie/${x.slug}`}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-panel px-3 text-xs hover:text-signal lg:min-h-8"
                    >
                      {KIND_ICON[x.kind] && <GameIcon id={KIND_ICON[x.kind]!} size={16} />}
                      <GameImageThumb slug={x.slug} size={20} />
                      {x.title}
                      <span aria-hidden="true">↗</span>
                      <span className={`rounded border px-1.5 py-0.5 ${tone[x.reliability] ?? tone.TO_CONFIRM}`}>{x.reliabilityLabel}</span>
                    </Link>
                  </li>
                );
                return (
                  <>
                    <ul className="mt-2 flex flex-wrap gap-2">{uniq.slice(0, 3).map(chip)}</ul>
                    {uniq.length > 3 && (
                      <details className="mt-1">
                        <summary className="flex min-h-11 cursor-pointer items-center text-sm text-dim">
                          {uniq.length - 3} autre{uniq.length - 3 > 1 ? 's' : ''} source{uniq.length - 3 > 1 ? 's' : ''}
                        </summary>
                        <ul className="mt-1 flex flex-wrap gap-2">{uniq.slice(3).map(chip)}</ul>
                      </details>
                    )}
                  </>
                );
              })()}
              <p className="mt-2 text-xs text-muted">{CONF[a.confidence]}.</p>
            </section>
          )}

          {a.followUps.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-muted">Pour aller plus loin</p>
              <ul className="flex flex-wrap gap-2" aria-label="Questions suivantes suggérées">
                {a.followUps.map((f) => (
                  <li key={f}>
                    <button type="button" className="btn min-h-11 text-left lg:min-h-9" disabled={disabled} onClick={() => onFollowUp(f)}>
                      {f}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <footer className="flex flex-wrap gap-2 border-t border-line pt-3">
            <button type="button" className="btn min-h-11 lg:min-h-9" onClick={onCopy}>
              Copier la réponse
            </button>
            {a.tool && TOOL_LINK[a.tool] && (
              <Link href={TOOL_LINK[a.tool]!.href} className="btn min-h-11 lg:min-h-9">
                {TOOL_LINK[a.tool]!.label}
              </Link>
            )}
            {a.links?.map((l) => (
              <Link key={l.href} href={l.href} className="btn min-h-11 lg:min-h-9">
                {l.label}
              </Link>
            ))}
            {canPrepareOperation && a.status === 'ANSWER' && a.tool === 'composition' && (
              <Link href={`/admin/operations?titre=${encodeURIComponent(turn.question.slice(0, 120))}`} className="btn min-h-11 lg:min-h-9">
                Préparer une opération
              </Link>
            )}
            {a.status === 'ANSWER' && (
              <button type="button" className="btn min-h-11 lg:min-h-9" onClick={onUseful}>
                Réponse utile
              </button>
            )}
            {a.status === 'ANSWER' && (
              <button type="button" className="btn min-h-11 lg:min-h-9" onClick={onReport}>
                Signaler une erreur
              </button>
            )}
          </footer>
        </div>
      )}
    </article>
  );
}

function ReportDialog({ onClose, onSend }: { onClose: () => void; onSend: (reason: string, comment: string) => Promise<void> }) {
  const [reason, setReason] = useState('WRONG');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="report-title"
      className="card w-[min(32rem,92vw)] p-5 text-fg backdrop:bg-black/60"
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void onSend(reason, comment).finally(() => setBusy(false));
        }}
        className="space-y-4"
      >
        <h2 id="report-title" className="text-lg font-medium">
          Signaler une réponse incorrecte
        </h2>
        <p className="text-sm text-dim">
          La question et la réponse seront relues par les éditeurs de l’encyclopédie, sans votre identité. Elles servent à corriger les
          fiches.
        </p>
        <fieldset className="space-y-1">
          <legend className="text-sm">Motif</legend>
          {REASONS.map(([v, l]) => (
            <label key={v} className="flex min-h-11 items-center gap-3 text-sm lg:min-h-8">
              <input type="radio" name="reason" value={v} checked={reason === v} onChange={() => setReason(v)} className="size-4" />
              {l}
            </label>
          ))}
        </fieldset>
        <label className="block text-sm">
          Précision (facultatif)
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={3} className="field mt-1 w-full" />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn min-h-11" onClick={() => ref.current?.close()}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary min-h-11" disabled={busy}>
            Envoyer
          </button>
        </div>
      </form>
    </dialog>
  );
}
