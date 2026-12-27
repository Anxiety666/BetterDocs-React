'use client';

import { useEffect, useRef, useState } from 'react';
import { useFeedback } from '../feedback';
import { DiscordEmbedPreview } from '../discord-embed-preview';
import { Empty } from '../ui/states';
import { GameIcon } from '../ui/game-icon';
import { APPLICATION_STATUS_ICON, TICKET_KIND_ICON, TICKET_STATUS_ICON, VOICE_ACTION_ICON } from '@/lib/premium-art';
import { Async, ChannelSelect, PanelHead, RoleChips, dateFr, newKey, useGuildLists, useLoad, useManagerApi } from './common';

const SAMPLE = { membre: 'Ayla', serveur: 'Votre serveur', nombre: '128', date: '27 décembre' };
const fill = (t: string) => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in SAMPLE ? SAMPLE[k as keyof typeof SAMPLE] : m));
const BANNERS = ['', 'accueil', 'depart', 'niveau', 'operation', 'rapport', 'saison'];

// -------------------------------------------------------------------------------------------------------------- accueil

interface Msg {
  title: string;
  description: string;
  color: number;
  footer: string;
  banner: string | null;
}
interface Welcome {
  enabled: boolean;
  welcomeChannelId: string | null;
  welcomeMessage: Msg;
  leaveEnabled: boolean;
  leaveChannelId: string | null;
  leaveMessage: Msg;
  rulesChannelId: string | null;
  rulesText: string;
  rulesRoleId: string | null;
  steps: { id: string; title: string; text: string }[];
  selfRoleIds: string[];
}

export function WelcomePanel({ csrf }: { csrf: string }) {
  const { get, post } = useManagerApi(csrf);
  const fb = useFeedback();
  const lists = useGuildLists(csrf, true, true);
  const state = useLoad(() => get<{ config: Welcome; onboarding: { started: number; done: number } }>('welcome/get'), []);
  const [draft, setDraft] = useState<Welcome | null>(null);
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [tab, setTab] = useState<'welcome' | 'leave'>('welcome');
  const cfg = draft ?? state.data?.config ?? null;
  const set = (p: Partial<Welcome>) => cfg && setDraft({ ...cfg, ...p });
  const msgKey = tab === 'welcome' ? 'welcomeMessage' : 'leaveMessage';

  async function save() {
    if (!cfg) return;
    if (cfg.steps.some((x) => x.title.trim().length === 0))
      return fb.error('Chaque étape du parcours doit avoir un titre : complétez ou retirez l’étape vide.');
    // `rulesMessageId` est tenu par le serveur (publication du règlement) : le schéma d'enregistrement le refuse.
    const input: Record<string, unknown> = { ...cfg };
    delete input.rulesMessageId;
    const r = await post('welcome/save', input);
    if (r.ok) {
      fb.success('Accueil enregistré.');
      setDraft(null);
      await state.reload();
    } else fb.error(r.message);
  }
  async function publish() {
    if (!cfg?.rulesChannelId) return fb.error('Choisissez d’abord le salon du règlement.');
    const r = await post('panels/rules', { channelId: cfg.rulesChannelId, banner: cfg.welcomeMessage.banner, idempotencyKey: newKey() });
    if (r.ok) fb.success('Règlement publié dans le salon.');
    else fb.error(r.message);
  }

  return (
    <section>
      <PanelHead
        icon="megaphone"
        title="Accueil et intégration"
        hint="Message d’arrivée, règlement à valider, parcours d’étapes et rôles en libre-service (jamais de rôle privilégié)."
      />
      <Async state={state}>
        {(d) =>
          cfg && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div className="flex gap-2" role="tablist" aria-label="Message">
                  {(['welcome', 'leave'] as const).map((t) => (
                    <button
                      key={t}
                      role="tab"
                      aria-selected={tab === t}
                      className={`btn ${tab === t ? 'btn-primary' : ''}`}
                      onClick={() => setTab(t)}
                    >
                      {t === 'welcome' ? 'Arrivée' : 'Départ'}
                    </button>
                  ))}
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={tab === 'welcome' ? cfg.enabled : cfg.leaveEnabled}
                    onChange={(e) => set(tab === 'welcome' ? { enabled: e.target.checked } : { leaveEnabled: e.target.checked })}
                  />
                  Activer ce message
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-dim">Salon</span>
                  <ChannelSelect
                    id="wl-ch"
                    value={tab === 'welcome' ? cfg.welcomeChannelId : cfg.leaveChannelId}
                    onChange={(v) => set(tab === 'welcome' ? { welcomeChannelId: v } : { leaveChannelId: v })}
                    channels={lists.channels}
                    kinds={['text', 'announcement']}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-dim">Titre</span>
                  <input
                    className="input w-full"
                    maxLength={100}
                    value={cfg[msgKey].title}
                    onChange={(e) => set({ [msgKey]: { ...cfg[msgKey], title: e.target.value } })}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-dim">Texte — variables : {'{membre} {serveur} {nombre} {date}'}</span>
                  <textarea
                    className="input min-h-28 w-full"
                    maxLength={1500}
                    value={cfg[msgKey].description}
                    onChange={(e) => set({ [msgKey]: { ...cfg[msgKey], description: e.target.value } })}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-dim">Bannière</span>
                  <select
                    className="input w-full"
                    value={cfg[msgKey].banner ?? ''}
                    onChange={(e) => set({ [msgKey]: { ...cfg[msgKey], banner: e.target.value || null } })}
                  >
                    {BANNERS.map((b) => (
                      <option key={b} value={b}>
                        {b || 'Aucune'}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-dim">Couleur</span>
                  <input
                    type="color"
                    className="input !h-11 w-16 p-1"
                    aria-label="Couleur"
                    value={`#${cfg[msgKey].color.toString(16).padStart(6, '0')}`}
                    onChange={(e) => set({ [msgKey]: { ...cfg[msgKey], color: parseInt(e.target.value.slice(1), 16) } })}
                  />
                </label>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display">Aperçu Discord</h3>
                  <div className="flex gap-1">
                    {(['desktop', 'phone'] as const).map((x) => (
                      <button
                        key={x}
                        className={`btn !py-1 ${device === x ? 'btn-primary' : ''}`}
                        aria-pressed={device === x}
                        onClick={() => setDevice(x)}
                      >
                        {x === 'desktop' ? 'PC' : 'Téléphone'}
                      </button>
                    ))}
                  </div>
                </div>
                <DiscordEmbedPreview
                  botName="El Zobbot"
                  banner={cfg[msgKey].banner}
                  thumbnail={null}
                  device={device}
                  message={{
                    embeds: [
                      {
                        title: fill(cfg[msgKey].title),
                        description: fill(cfg[msgKey].description),
                        color: cfg[msgKey].color,
                        footer: cfg[msgKey].footer ? { text: fill(cfg[msgKey].footer) } : undefined,
                      },
                    ],
                  }}
                />
                <p className="text-xs text-dim">
                  Valeurs d’exemple. Intégrations commencées : {d.onboarding.started} · terminées : {d.onboarding.done}.
                </p>
              </div>
              <div className="card space-y-3 p-4 lg:col-span-2">
                <h3 className="font-display">Règlement et rôles</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">
                    <span className="mb-1 block text-dim">Salon du règlement</span>
                    <ChannelSelect
                      id="rl-ch"
                      value={cfg.rulesChannelId}
                      onChange={(v) => set({ rulesChannelId: v })}
                      channels={lists.channels}
                      kinds={['text', 'announcement']}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-dim">Rôle donné à l’acceptation</span>
                    <select
                      className="input w-full"
                      value={cfg.rulesRoleId ?? ''}
                      onChange={(e) => set({ rulesRoleId: e.target.value || null })}
                    >
                      <option value="">— aucun —</option>
                      {lists.roles
                        .filter((r) => !r.isEveryone && !r.managed)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                <textarea
                  className="input min-h-24 w-full"
                  aria-label="Texte du règlement"
                  maxLength={3000}
                  value={cfg.rulesText}
                  onChange={(e) => set({ rulesText: e.target.value })}
                />
                <div>
                  <p className="mb-1 text-sm text-dim">Rôles en libre-service (le serveur refuse tout rôle privilégié) :</p>
                  <RoleChips
                    roles={lists.roles}
                    selected={cfg.selfRoleIds}
                    max={20}
                    onToggle={(id) =>
                      set({
                        selfRoleIds: cfg.selfRoleIds.includes(id) ? cfg.selfRoleIds.filter((x) => x !== id) : [...cfg.selfRoleIds, id],
                      })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm text-dim">Étapes du parcours ({cfg.steps.length}/8)</p>
                  {cfg.steps.map((s, i) => (
                    <div key={s.id} className="flex flex-wrap gap-2">
                      <input
                        className="input flex-1"
                        aria-label={`Titre de l’étape ${i + 1}`}
                        value={s.title}
                        maxLength={80}
                        onChange={(e) => set({ steps: cfg.steps.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)) })}
                      />
                      <input
                        className="input flex-[2]"
                        aria-label={`Texte de l’étape ${i + 1}`}
                        value={s.text}
                        maxLength={600}
                        onChange={(e) => set({ steps: cfg.steps.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x)) })}
                      />
                      <button className="btn" onClick={() => set({ steps: cfg.steps.filter((x) => x.id !== s.id) })}>
                        Retirer
                      </button>
                    </div>
                  ))}
                  {cfg.steps.length < 8 && (
                    <button
                      className="btn"
                      onClick={() =>
                        set({
                          steps: [
                            ...cfg.steps,
                            { id: `etape-${cfg.steps.length + 1}-${Date.now().toString(36).slice(-4)}`, title: 'Nouvelle étape', text: '' },
                          ],
                        })
                      }
                    >
                      Ajouter une étape
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-primary" disabled={!draft} onClick={() => void save()}>
                    Enregistrer
                  </button>
                  <button
                    className="btn"
                    disabled={!!draft}
                    onClick={() => void publish()}
                    title={draft ? 'Enregistrez d’abord' : undefined}
                  >
                    Publier le règlement dans le salon
                  </button>
                </div>
              </div>
            </div>
          )
        }
      </Async>
    </section>
  );
}

// -------------------------------------------------------------------------------------------------------------- tickets

interface Category {
  key: string;
  label: string;
  description: string;
  kind: string;
  handlerRoleIds: string[];
  parentChannelId: string | null;
  questions: { id: string; label: string; required: boolean; maxLength: number }[];
  firstResponseMin: number;
  resolveMin: number;
  confidential: boolean;
  enabled: boolean;
  position: number;
}
interface Ticket {
  id: string;
  number: number;
  category: { key: string; label: string; kind: string; confidential: boolean };
  subject: string;
  status: string;
  priority: string;
  createdAt: string;
  firstResponseOverdue: boolean;
  resolveOverdue: boolean;
  version: number;
  closedAt: string | null;
}
const STATUS: Record<string, string> = { OPEN: 'Ouvert', IN_PROGRESS: 'En cours', WAITING: 'En attente', CLOSED: 'Fermé' };
const PRIO: Record<string, string> = { LOW: 'Basse', NORMAL: 'Normale', HIGH: 'Haute', URGENT: 'Urgente' };

export function TicketsPanel({ csrf, canHandle, canManage }: { csrf: string; canHandle: boolean; canManage: boolean }) {
  const { get, post } = useManagerApi(csrf);
  const fb = useFeedback();
  const lists = useGuildLists(csrf, true, true);
  const [filter, setFilter] = useState('');
  const stats = useLoad(
    () => get<{ open: number; closed: number; urgent: number; overdue: number; averageResolutionMinutes: number | null }>('tickets/stats'),
    [],
  );
  const list = useLoad(() => get<{ tickets: Ticket[] }>('tickets/list', { status: filter }), [filter]);
  const cats = useLoad(() => get<{ categories: Category[] }>('tickets/categories'), []);
  const [edit, setEdit] = useState<Category | null>(null);
  const [panelChannel, setPanelChannel] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const editing = edit !== null;
  useEffect(() => {
    if (editing) formRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [editing]);

  async function change(t: Ticket, ch: unknown, done: string) {
    const r = await post('tickets/change', { id: t.id, version: t.version, change: ch });
    if (r.ok) {
      fb.success(done);
      await Promise.all([list.reload(), stats.reload()]);
    } else fb.error(r.message);
  }
  async function closeTicket(t: Ticket) {
    const ok = await fb.confirm({
      title: `Fermer le ticket n° ${t.number} ?`,
      message: 'Le ticket sera marqué comme fermé (motif : « Fermé depuis le site »). Vous pourrez le rouvrir ensuite.',
      confirmLabel: 'Fermer le ticket',
    });
    if (ok) await change(t, { kind: 'close', reason: 'Fermé depuis le site' }, `Ticket n° ${t.number} fermé.`);
  }
  async function saveCat() {
    if (!edit) return;
    const r = await post('tickets/category-save', edit);
    if (r.ok) {
      fb.success('Catégorie enregistrée.');
      setEdit(null);
      await cats.reload();
    } else fb.error(r.message);
  }
  async function publish() {
    if (!panelChannel) return fb.error('Choisissez le salon où publier le panneau.');
    const r = await post('panels/tickets', { channelId: panelChannel, banner: null, idempotencyKey: newKey() });
    if (r.ok) fb.success('Panneau publié.');
    else fb.error(r.message);
  }

  return (
    <section>
      <PanelHead
        icon="bell"
        title="TICKET CENTER"
        hint="Demandes privées ouvertes depuis Discord : catégories, SLA, priorités, suivi. Les catégories confidentielles ne sont visibles que de leurs gestionnaires."
      />
      <Async state={stats}>
        {(s) => (
          <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Ouverts', s.open],
              ['Urgents', s.urgent],
              ['En retard', s.overdue],
              ['Résolution moyenne', s.averageResolutionMinutes === null ? 'n.d.' : `${s.averageResolutionMinutes} min`],
            ].map(([k, v]) => (
              <div key={k as string} className="tile p-3">
                <dt className="text-xs text-dim">{k}</dt>
                <dd className="stat-num text-xl tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </Async>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <select className="input" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Statut">
          <option value="">Tous les statuts</option>
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <Async state={list}>
        {(d) =>
          d.tickets.length === 0 ? (
            <Empty>Aucun ticket.</Empty>
          ) : (
            <ul className="card divide-y divide-line p-0">
              {d.tickets.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <GameIcon id={TICKET_KIND_ICON[t.category.kind] ?? 'ticket-assistance'} size={32} />
                  <span className="tabular-nums text-dim">#{t.number}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{t.subject}</p>
                    <p className="text-xs text-dim">
                      {t.category.label} · {dateFr(t.createdAt)}
                      {(t.firstResponseOverdue || t.resolveOverdue) && <span className="text-signal"> · ● en retard</span>}
                    </p>
                  </div>
                  <span className="chip inline-flex items-center gap-1">
                    <GameIcon id={TICKET_STATUS_ICON[t.status] ?? 'ticket-ouvert'} size={20} />
                    {STATUS[t.status] ?? t.status}
                  </span>
                  {canHandle && t.status !== 'CLOSED' ? (
                    <>
                      <select
                        className="input !py-1"
                        aria-label={`Priorité du ticket ${t.number}`}
                        value={t.priority}
                        onChange={(e) => void change(t, { kind: 'priority', priority: e.target.value }, 'Priorité modifiée.')}
                      >
                        {Object.entries(PRIO).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <button
                        className="btn !py-1"
                        disabled={t.status === 'IN_PROGRESS'}
                        onClick={() => void change(t, { kind: 'status', status: 'IN_PROGRESS' }, `Ticket n° ${t.number} pris en charge.`)}
                      >
                        {t.status === 'IN_PROGRESS' ? 'Pris en charge' : 'Prendre'}
                      </button>
                      <button className="btn !py-1" onClick={() => void closeTicket(t)}>
                        Fermer
                      </button>
                    </>
                  ) : (
                    canHandle && (
                      <button className="btn !py-1" onClick={() => void change(t, { kind: 'reopen' }, `Ticket n° ${t.number} rouvert.`)}>
                        Rouvrir
                      </button>
                    )
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Async>
      {canManage && (
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-display">Catégories</h3>
            <div className="flex gap-2">
              <ChannelSelect
                id="tk-panel"
                label="Salon du panneau de tickets"
                value={panelChannel}
                onChange={setPanelChannel}
                channels={lists.channels}
                kinds={['text', 'announcement']}
              />
              <button className="btn" onClick={() => void publish()}>
                Publier le panneau
              </button>
              <button
                className="btn btn-primary"
                onClick={() =>
                  setEdit({
                    key: '',
                    label: '',
                    description: '',
                    kind: 'SUPPORT',
                    handlerRoleIds: [],
                    parentChannelId: null,
                    questions: [],
                    firstResponseMin: 120,
                    resolveMin: 1440,
                    confidential: false,
                    enabled: true,
                    position: 0,
                  })
                }
              >
                Nouvelle catégorie
              </button>
            </div>
          </div>
          <Async state={cats}>
            {(c) => (
              <ul className="card divide-y divide-line p-0">
                {c.categories.map((x) => (
                  <li key={x.key} className="flex items-center gap-2 px-3 py-2.5">
                    <GameIcon id={TICKET_KIND_ICON[x.kind] ?? 'ticket-assistance'} size={32} />
                    <span className="flex-1">
                      {x.label} {x.confidential && <span className="chip">Confidentiel</span>}{' '}
                      {!x.enabled && <span className="chip">Désactivé</span>}
                    </span>
                    <button className="btn !py-1" onClick={() => setEdit(x)}>
                      Modifier
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Async>
          {edit && (
            <form
              ref={formRef}
              className="card mt-3 space-y-2 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void saveCat();
              }}
            >
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="mb-1 block text-dim">Identifiant (minuscules, sans espace)</span>
                  <input
                    className="input w-full"
                    placeholder="assistance"
                    pattern="[a-z0-9_-]{2,24}"
                    required
                    value={edit.key}
                    onChange={(e) => setEdit({ ...edit, key: e.target.value })}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-dim">Nom affiché</span>
                  <input
                    className="input w-full"
                    placeholder="Assistance"
                    required
                    minLength={2}
                    maxLength={60}
                    value={edit.label}
                    onChange={(e) => setEdit({ ...edit, label: e.target.value })}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-dim">Type (icône et usage)</span>
                  <select className="input w-full" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>
                    {Object.entries(CATEGORY_KIND_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <input
                className="input w-full"
                aria-label="Description"
                placeholder="Description"
                maxLength={200}
                value={edit.description}
                onChange={(e) => setEdit({ ...edit, description: e.target.value })}
              />
              <p className="text-sm text-dim">Rôles gestionnaires (au moins un)</p>
              <RoleChips
                roles={lists.roles}
                selected={edit.handlerRoleIds}
                max={8}
                onToggle={(id) =>
                  setEdit({
                    ...edit,
                    handlerRoleIds: edit.handlerRoleIds.includes(id)
                      ? edit.handlerRoleIds.filter((x) => x !== id)
                      : [...edit.handlerRoleIds, id],
                  })
                }
              />
              <label className="block text-sm">
                <span className="mb-1 block text-dim">Catégorie Discord des salons de ticket</span>
                <ChannelSelect
                  id="tk-parent"
                  value={edit.parentChannelId}
                  onChange={(v) => setEdit({ ...edit, parentChannelId: v })}
                  channels={lists.channels}
                  kinds={['category']}
                />
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block text-dim">1re réponse (min)</span>
                  <input
                    className="input w-full"
                    type="number"
                    min={5}
                    max={10080}
                    value={edit.firstResponseMin}
                    onChange={(e) => setEdit({ ...edit, firstResponseMin: Number(e.target.value) })}
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-dim">Résolution (min)</span>
                  <input
                    className="input w-full"
                    type="number"
                    min={15}
                    max={43200}
                    value={edit.resolveMin}
                    onChange={(e) => setEdit({ ...edit, resolveMin: Number(e.target.value) })}
                  />
                </label>
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={edit.confidential} onChange={(e) => setEdit({ ...edit, confidential: e.target.checked })} />{' '}
                Confidentielle (réservée aux gestionnaires)
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} /> Activée
              </label>
              <div className="flex gap-2">
                <button className="btn btn-primary" disabled={edit.handlerRoleIds.length === 0}>
                  Enregistrer
                </button>
                <button type="button" className="btn" onClick={() => setEdit(null)}>
                  Annuler
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

// ----------------------------------------------------------------------------------------------------------- recrutement

interface App {
  id: string;
  number: number;
  applicant: string;
  status: string;
  createdAt: string;
  notes: number;
  version: number;
}
interface AppDetail {
  id: string;
  number: number;
  status: string;
  answers: unknown;
  version: number;
  profile: { name: string; roles: string[]; joinedAt: string | null } | null;
  notes: { id: string; text: string; at: string; author: string | null }[];
}
/** Réponses d'une candidature : question (libellé actuel si elle existe encore) puis réponse, texte brut. */
function AnswerList({ answers, questions }: { answers: unknown; questions: { id: string; label: string }[] }) {
  const rows = Array.isArray(answers)
    ? answers.filter((x): x is { id: string; answer: string } => !!x && typeof x === 'object' && 'answer' in x)
    : [];
  if (rows.length === 0) return <p className="text-sm text-dim">Aucune réponse enregistrée.</p>;
  return (
    <dl className="space-y-3 rounded-lg border border-line p-3 text-sm">
      {rows.map((r, i) => (
        <div key={`${r.id}-${i}`}>
          <dt className="text-dim">{questions.find((q) => q.id === r.id)?.label ?? 'Question retirée du formulaire'}</dt>
          <dd className="whitespace-pre-wrap">{String(r.answer)}</dd>
        </div>
      ))}
    </dl>
  );
}
const CATEGORY_KIND_LABEL: Record<string, string> = {
  SUPPORT: 'Assistance',
  RECRUITMENT: 'Recrutement',
  REPORT: 'Signalement',
  ADMIN: 'Administratif',
  FINANCE: 'Finances',
  CUSTOM: 'Autre',
};
const APP_STATUS: Record<string, string> = { NEW: 'Nouvelle', HOLD: 'En attente', ACCEPTED: 'Acceptée', REFUSED: 'Refusée' };

export function RecruitmentPanel({ csrf, canReview, canManage }: { csrf: string; canReview: boolean; canManage: boolean }) {
  const { get, post } = useManagerApi(csrf);
  const fb = useFeedback();
  const lists = useGuildLists(csrf, true, true);
  const [filter, setFilter] = useState('');
  const list = useLoad(() => get<{ applications: App[] }>('recruitment/list', { status: filter }), [filter]);
  const [open, setOpen] = useState<string | null>(null);
  const detail = useLoad(
    () =>
      open
        ? get<{ application: AppDetail }>('recruitment/get', { id: open })
        : Promise.resolve({ ok: true as const, data: { application: null as unknown as AppDetail } }),
    [open],
  );
  const config = useLoad(
    () =>
      get<{
        config: {
          enabled: boolean;
          questions: { id: string; label: string; required: boolean; maxLength: number }[];
          notifyChannelId: string | null;
          acceptRoleId: string | null;
          acceptedTemplate: string;
          refusedTemplate: string;
        };
      }>('recruitment/config'),
    [],
  );
  const [cfg, setCfg] = useState<NonNullable<typeof config.data>['config'] | null>(null);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const c = cfg ?? config.data?.config ?? null;

  async function decide(a: AppDetail, decision: 'ACCEPTED' | 'REFUSED' | 'HOLD') {
    const r = await post('recruitment/decide', { id: a.id, version: a.version, decision, publicReason: reason });
    if (r.ok) {
      fb.success('Décision enregistrée.');
      setReason('');
      await Promise.all([list.reload(), detail.reload()]);
    } else fb.error(r.message);
  }
  async function addNote(a: AppDetail) {
    const r = await post('recruitment/note', { id: a.id, text: note });
    if (r.ok) {
      fb.success('Note ajoutée.');
      setNote('');
      await detail.reload();
    } else fb.error(r.message);
  }
  async function saveCfg() {
    if (!c) return;
    const r = await post('recruitment/config-save', c);
    if (r.ok) {
      fb.success('Recrutement enregistré.');
      setCfg(null);
      await config.reload();
    } else fb.error(r.message);
  }
  async function publish() {
    if (!c?.notifyChannelId) return fb.error('Choisissez un salon pour publier le bouton.');
    const r = await post('panels/recruitment', { channelId: c.notifyChannelId, banner: null, idempotencyKey: newKey() });
    if (r.ok) fb.success('Panneau publié.');
    else fb.error(r.message);
  }

  const a = detail.data?.application ?? null;
  return (
    <section>
      <PanelHead
        icon="members"
        title="Centre de recrutement"
        hint="Candidatures déposées depuis Discord. Les réponses restent sur le site, jamais dans un salon."
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <div>
          <select className="input mb-2" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Statut">
            <option value="">Toutes</option>
            {Object.entries(APP_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Async state={list}>
            {(d) =>
              d.applications.length === 0 ? (
                <Empty>Aucune candidature.</Empty>
              ) : (
                <ul className="card divide-y divide-line p-0">
                  {d.applications.map((x) => (
                    <li key={x.id}>
                      <button
                        className={`flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-panel ${open === x.id ? 'bg-panel' : ''}`}
                        onClick={() => setOpen(x.id)}
                      >
                        <span className="tabular-nums text-dim">#{x.number}</span>
                        <span className="flex-1 truncate">{x.applicant}</span>
                        <span className="chip inline-flex items-center gap-1">
                          <GameIcon id={APPLICATION_STATUS_ICON[x.status] ?? 'recrutement-nouvelle'} size={20} />
                          {APP_STATUS[x.status] ?? x.status}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            }
          </Async>
        </div>
        <div className="card p-4">
          {!a ? (
            <p className="text-sm text-dim">Choisissez une candidature.</p>
          ) : (
            <div className="space-y-3">
              <h3 className="font-display">
                Candidature #{a.number} — {a.profile?.name ?? 'Ancien membre'}
              </h3>
              {a.profile && (
                <p className="text-sm text-dim">
                  Rôles : {a.profile.roles.join(', ') || 'aucun'}
                  {a.profile.joinedAt && ` · arrivé le ${dateFr(a.profile.joinedAt)}`}
                </p>
              )}
              <AnswerList answers={a.answers} questions={c?.questions ?? []} />
              {canReview && (
                <>
                  <ul className="space-y-1 text-sm">
                    {a.notes.map((n) => (
                      <li key={n.id}>
                        <span className="text-dim">
                          {n.author ?? '—'} · {dateFr(n.at)} :
                        </span>{' '}
                        {n.text}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <input
                      className="input flex-1"
                      aria-label="Note interne"
                      value={note}
                      maxLength={1000}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Note interne"
                    />
                    <button className="btn" disabled={note.trim().length < 2} onClick={() => void addNote(a)}>
                      Ajouter
                    </button>
                  </div>
                  <input
                    className="input w-full"
                    aria-label="Motif communiqué au candidat"
                    placeholder="Motif communiqué (facultatif)"
                    maxLength={200}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-primary" onClick={() => void decide(a, 'ACCEPTED')}>
                      Accepter
                    </button>
                    <button className="btn" onClick={() => void decide(a, 'HOLD')}>
                      Mettre en attente
                    </button>
                    <button className="btn btn-danger" onClick={() => void decide(a, 'REFUSED')}>
                      Refuser
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {canManage && c && (
        <div className="card mt-6 space-y-3 p-4">
          <h3 className="font-display">Formulaire et réglages</h3>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={c.enabled} onChange={(e) => setCfg({ ...c, enabled: e.target.checked })} /> Recrutement ouvert
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-dim">Salon des notifications (sans aucune réponse)</span>
            <ChannelSelect
              id="rc-ch"
              value={c.notifyChannelId}
              onChange={(v) => setCfg({ ...c, notifyChannelId: v })}
              channels={lists.channels}
              kinds={['text', 'announcement']}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-dim">Rôle donné à l’acceptation</span>
            <select
              className="input w-full"
              value={c.acceptRoleId ?? ''}
              onChange={(e) => setCfg({ ...c, acceptRoleId: e.target.value || null })}
            >
              <option value="">— aucun —</option>
              {lists.roles
                .filter((r) => !r.isEveryone && !r.managed)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </label>
          {c.questions.map((q, i) => (
            <div key={q.id} className="flex gap-2">
              <input
                className="input flex-1"
                aria-label={`Question ${i + 1}`}
                value={q.label}
                maxLength={45}
                onChange={(e) => setCfg({ ...c, questions: c.questions.map((x) => (x.id === q.id ? { ...x, label: e.target.value } : x)) })}
              />
              <button
                className="btn"
                disabled={c.questions.length <= 1}
                onClick={() => setCfg({ ...c, questions: c.questions.filter((x) => x.id !== q.id) })}
              >
                Retirer
              </button>
            </div>
          ))}
          {c.questions.length < 5 && (
            <button
              className="btn"
              onClick={() =>
                setCfg({
                  ...c,
                  questions: [
                    ...c.questions,
                    { id: `q${Date.now().toString(36).slice(-6)}`, label: 'Nouvelle question', required: true, maxLength: 400 },
                  ],
                })
              }
            >
              Ajouter une question
            </button>
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-dim">Message envoyé à l’acceptation ({'{membre}'} = pseudo)</span>
            <textarea
              className="input min-h-20 w-full"
              maxLength={600}
              value={c.acceptedTemplate}
              onChange={(e) => setCfg({ ...c, acceptedTemplate: e.target.value })}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-dim">Message envoyé au refus (vide = motif communiqué seulement)</span>
            <textarea
              className="input min-h-20 w-full"
              maxLength={600}
              value={c.refusedTemplate}
              onChange={(e) => setCfg({ ...c, refusedTemplate: e.target.value })}
            />
          </label>
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={!cfg} onClick={() => void saveCfg()}>
              Enregistrer
            </button>
            <button className="btn" disabled={!!cfg} onClick={() => void publish()}>
              Publier le bouton « Postuler »
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------------------------------------------------------ vocal

interface Voice {
  enabled: boolean;
  triggerChannelId: string | null;
  categoryId: string | null;
  nameTemplate: string;
  defaultLimit: number;
  maxLimit: number;
  deleteWhenEmpty: boolean;
  emptyDelaySec: number;
}

export function VoicePanel({ csrf }: { csrf: string }) {
  const { get, post } = useManagerApi(csrf);
  const fb = useFeedback();
  const lists = useGuildLists(csrf, false, true);
  const state = useLoad(() => get<{ config: Voice }>('voice/config'), []);
  const [draft, setDraft] = useState<Voice | null>(null);
  const v = draft ?? state.data?.config ?? null;
  async function save() {
    if (!v) return;
    const r = await post('voice/config-save', v);
    if (r.ok) {
      fb.success('Salons vocaux temporaires enregistrés.');
      setDraft(null);
      await state.reload();
    } else fb.error(r.message);
  }
  return (
    <section>
      <PanelHead
        icon="bolt"
        title="Salons vocaux temporaires"
        hint="Un membre rejoint le salon déclencheur : le bot crée son salon, lui en donne la gestion et le supprime quand il est vide."
      />
      <Async state={state}>
        {() =>
          v && (
            <form
              className="card max-w-xl space-y-3 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={v.enabled} onChange={(e) => setDraft({ ...v, enabled: e.target.checked })} /> Activé
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-dim">Salon déclencheur (vocal)</span>
                <ChannelSelect
                  id="vx-trg"
                  value={v.triggerChannelId}
                  onChange={(x) => setDraft({ ...v, triggerChannelId: x })}
                  channels={lists.channels}
                  kinds={['voice']}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-dim">Catégorie des salons créés</span>
                <ChannelSelect
                  id="vx-cat"
                  value={v.categoryId}
                  onChange={(x) => setDraft({ ...v, categoryId: x })}
                  channels={lists.channels}
                  kinds={['category']}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-dim">Modèle de nom — {'{pseudo}'}</span>
                <input
                  className="input w-full"
                  value={v.nameTemplate}
                  minLength={2}
                  maxLength={60}
                  onChange={(e) => setDraft({ ...v, nameTemplate: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm">
                  <span className="mb-1 block text-dim">Limite par défaut (0 = aucune)</span>
                  <input
                    className="input w-full"
                    type="number"
                    min={0}
                    max={99}
                    value={v.defaultLimit}
                    onChange={(e) => setDraft({ ...v, defaultLimit: Number(e.target.value) })}
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-dim">Limite maximale</span>
                  <input
                    className="input w-full"
                    type="number"
                    min={2}
                    max={99}
                    value={v.maxLimit}
                    onChange={(e) => setDraft({ ...v, maxLimit: Number(e.target.value) })}
                  />
                </label>
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={v.deleteWhenEmpty}
                  onChange={(e) => setDraft({ ...v, deleteWhenEmpty: e.target.checked })}
                />{' '}
                Supprimer quand vide, après
                <input
                  className="input w-20"
                  type="number"
                  min={10}
                  max={3600}
                  aria-label="Délai en secondes"
                  value={v.emptyDelaySec}
                  onChange={(e) => setDraft({ ...v, emptyDelaySec: Number(e.target.value) })}
                />{' '}
                s
              </label>
              <button className="btn btn-primary" disabled={!draft}>
                Enregistrer
              </button>
              <aside className="rounded-lg border border-line p-3 text-sm" aria-label="Commandes du propriétaire d’un salon">
                <h3 className="mb-2 font-display">Ce que peut faire le propriétaire d’un salon</h3>
                <ul className="space-y-2">
                  {(
                    [
                      ['verrou', 'Verrouiller le salon', 'Personne d’autre ne peut le rejoindre tant qu’il est verrouillé.'],
                      ['limite', 'Fixer une limite', 'Jusqu’à la limite maximale ci-dessus ; jamais au-delà.'],
                      ['transfert', 'Transférer la propriété', 'Seulement à un membre présent dans le salon qui n’a pas déjà le sien.'],
                    ] as const
                  ).map(([k, t, h]) => (
                    <li key={k} className="flex items-center gap-3">
                      <GameIcon id={VOICE_ACTION_ICON[k]} size={36} />
                      <span>
                        <span className="font-medium">{t}</span> <span className="text-dim">— {h}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </aside>
            </form>
          )
        }
      </Async>
    </section>
  );
}
