import { parseAmount } from '../contributions/amount';
import { validateComment } from '../contributions/service';
import { categoryKey } from '../treasury/constants';
import { listCategories, type CategoryDto } from '../treasury/categories';
import { getCurrentInitialization } from '../treasury/initialization';
import { getTreasuryEntry, recordTreasuryEntry, type TreasuryEntryDto } from '../treasury/entries';
import { computeBalance } from '../treasury/summary';
import { getActiveSession } from '../sessions/active';
import { authorizeCommand, type CommandActor, type CommandEnv } from './authorize';
import type { CommandName } from './catalog';
import { CONFIRMATION_TTL_MS, refuse, type Refusal } from './transactions';

/**
 * Écriture de trésorerie via Discord (`/recette`, `/decaissement`) : PRÉPARATION (validation, catégorie, caisse initialisée,
 * aperçu) puis CONFIRMATION par bouton. Même fonction d'écriture que le site (`recordTreasuryEntry`), même clé d'anti-doublon
 * (identifiant de l'interaction d'origine) : un double clic ou un rejeu ne crée JAMAIS deux opérations.
 */

export type TreasuryKind = 'INCOME' | 'EXPENSE';
const commandOf = (kind: TreasuryKind): CommandName => (kind === 'INCOME' ? 'recette' : 'decaissement');
const directionOf = (kind: TreasuryKind) => (kind === 'INCOME' ? 'IN' : 'OUT');
const keyOf = (pendingId: string) => `dct-${pendingId}`;

const NOT_INITIALIZED =
  'La caisse du clan n’est pas encore initialisée : le fondateur doit d’abord déclarer le montant disponible depuis la page Banque du site.';
const CATEGORY_INVALID =
  'Cette catégorie est introuvable, inactive, ou ne correspond pas au sens de l’opération. Choisissez une catégorie dans la liste proposée.';
const SESSION_CHANGED_MESSAGE = 'Cette demande date d’une session de jeu précédente : rien n’a été enregistré. Relancez la commande.';
const FINAL_MESSAGES = {
  expired: 'Cette confirmation a expiré. Relancez la commande.',
  cancelled: 'Cette demande a été annulée : rien n’a été enregistré.',
  refused: 'Cette demande a été refusée : rien n’a été enregistré.',
} as const;

export interface TreasuryPreview {
  ok: true;
  pendingId: string;
  kind: TreasuryKind;
  category: CategoryDto;
  amount: string;
  comment: string | null;
  occurredAt: string;
  expiresAt: string;
}

/** Retrouve une catégorie ACTIVE du bon sens à partir de l'identifiant (choix de la liste) ou, à défaut, de son nom saisi. */
async function resolveCategory(env: CommandEnv, kind: TreasuryKind, text: string): Promise<CategoryDto | null> {
  const all = await listCategories(env.prisma, { direction: directionOf(kind) });
  const wanted = text.trim();
  return all.find((c) => c.id === wanted) ?? all.find((c) => categoryKey(c.name) === categoryKey(wanted)) ?? null;
}

export async function prepareTreasuryEntry(
  env: CommandEnv,
  actor: CommandActor,
  p: { interactionId: string; kind: TreasuryKind; amountText: string; categoryText: string; comment: string | null | undefined },
): Promise<TreasuryPreview | Refusal> {
  const issues: { field: string; message: string }[] = [];
  const amount = parseAmount(p.amountText);
  if (!amount.ok) issues.push({ field: 'montant', message: amount.message });
  const comment = validateComment(p.comment);
  if (comment.issue) issues.push({ field: 'commentaire', message: comment.issue.message });
  if (issues.length > 0 || !amount.ok) return refuse('invalid', 'Certaines informations sont invalides.', issues);

  if (!(await getCurrentInitialization(env.prisma))) return refuse('not_initialized', NOT_INITIALIZED);
  const category = await resolveCategory(env, p.kind, p.categoryText);
  if (!category) return refuse('category_invalid', CATEGORY_INVALID);

  const now = env.now();
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);
  await env.prisma.discordTreasuryPending.create({
    data: {
      id: p.interactionId,
      actorDiscordId: actor.discordId,
      kind: p.kind,
      categoryId: category.id,
      amount: amount.value,
      comment: comment.value,
      occurredAt: now,
      expiresAt,
    },
  });
  return {
    ok: true,
    pendingId: p.interactionId,
    kind: p.kind,
    category,
    amount: amount.value,
    comment: comment.value,
    occurredAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
}

export interface TreasuryRecorded {
  ok: true;
  duplicate: boolean;
  kind: TreasuryKind;
  entry: TreasuryEntryDto;
  /** Solde calculé APRÈS l'opération (null si la caisse n'est plus initialisée, cas impossible en pratique). */
  balance: string | null;
}

async function resultFor(env: CommandEnv, pendingId: string, duplicate: boolean): Promise<TreasuryRecorded | Refusal> {
  const row = await env.prisma.discordTreasuryPending.findUnique({ where: { id: pendingId } });
  if (!row?.entryId) return refuse('not_found', 'Cette demande est introuvable.');
  const entry = await getTreasuryEntry(env.prisma, row.entryId);
  if (!entry) return refuse('not_found', 'Cette demande est introuvable.');
  const bal = await computeBalance(env.prisma);
  return { ok: true, duplicate, kind: row.kind as TreasuryKind, entry, balance: bal ? bal.balance.toString() : null };
}

export async function confirmTreasuryEntry(
  env: CommandEnv,
  p: { pendingId: string; actorDiscordId: string },
): Promise<TreasuryRecorded | Refusal> {
  let row = await env.prisma.discordTreasuryPending.findUnique({ where: { id: p.pendingId } });
  if (!row) return refuse('not_found', 'Cette demande est introuvable ou trop ancienne. Relancez la commande.');
  if (row.actorDiscordId !== p.actorDiscordId) return refuse('not_yours', 'Seul l’auteur de la commande peut confirmer cette demande.');
  const kind = row.kind as TreasuryKind;

  if (row.status === 'confirmed' && row.entryId) return resultFor(env, row.id, true);
  if (row.status === 'cancelled' || row.status === 'expired' || row.status === 'refused')
    return refuse(row.status, FINAL_MESSAGES[row.status]);

  const now = env.now();
  if (row.status === 'pending' && row.expiresAt.getTime() <= now.getTime()) {
    await env.prisma.discordTreasuryPending.updateMany({
      where: { id: row.id, status: 'pending' },
      data: { status: 'expired', resolvedAt: now },
    });
    return refuse('expired', FINAL_MESSAGES.expired);
  }

  // Une confirmation créée avant le début de la session de jeu active (Wipe intervenu entre-temps) n'est plus valable.
  const activeSession = await getActiveSession(env.prisma);
  if (row.status === 'pending' && activeSession && row.createdAt.getTime() < new Date(activeSession.startedAt).getTime()) {
    await env.prisma.discordTreasuryPending.updateMany({
      where: { id: row.id, status: 'pending' },
      data: { status: 'refused', resolvedAt: now },
    });
    return refuse('refused', SESSION_CHANGED_MESSAGE);
  }

  // Revérification COMPLÈTE : droits en direct, commande active, caisse initialisée, catégorie toujours valable.
  const auth = await authorizeCommand(env, commandOf(kind), p.actorDiscordId, { fresh: true, countRate: false });
  if (!auth.ok) {
    if (auth.code !== 'unverifiable') await closeAs(env, row.id, 'refused', now);
    return refuse(auth.code === 'unverifiable' ? 'unverifiable' : 'denied', auth.message);
  }
  if (!(await getCurrentInitialization(env.prisma))) {
    await closeAs(env, row.id, 'refused', now);
    return refuse('not_initialized', NOT_INITIALIZED);
  }
  const category = await env.prisma.treasuryCategory.findUnique({ where: { id: row.categoryId } });
  if (!category || !category.active || category.direction !== directionOf(kind)) {
    await closeAs(env, row.id, 'refused', now);
    return refuse('category_invalid', CATEGORY_INVALID);
  }

  // Réservation atomique : un seul clic « gagne » ; un second clic voit l'état confirmé (et l'idempotence fait le reste).
  if (row.status === 'pending') {
    const claim = await env.prisma.discordTreasuryPending.updateMany({
      where: { id: row.id, status: 'pending', expiresAt: { gt: now } },
      data: { status: 'confirmed', resolvedAt: now },
    });
    if (claim.count === 0) {
      const fresh = await env.prisma.discordTreasuryPending.findUnique({ where: { id: row.id } });
      if (!fresh) return refuse('not_found', 'Cette demande est introuvable.');
      if (fresh.status === 'cancelled' || fresh.status === 'expired' || fresh.status === 'refused')
        return refuse(fresh.status, FINAL_MESSAGES[fresh.status]);
      row = fresh;
    }
  }

  const result = await recordTreasuryEntry(env.prisma, {
    actor: { discordId: auth.actor.discordId, username: auth.actor.username, via: 'discord' },
    kind,
    categoryId: row.categoryId,
    input: { amount: row.amount.toFixed(0), occurredAt: row.occurredAt, comment: row.comment },
    idempotencyKey: keyOf(row.id),
    now,
  });
  if (!result.ok) {
    await closeAs(env, row.id, 'refused', now);
    if (result.code === 'not_initialized') return refuse('not_initialized', NOT_INITIALIZED);
    if (result.code === 'category_invalid') return refuse('category_invalid', CATEGORY_INVALID);
    return refuse('invalid', 'La demande ne peut pas être enregistrée.', result.code === 'invalid' ? result.issues : undefined);
  }
  await env.prisma.discordTreasuryPending.updateMany({
    where: { id: row.id, entryId: null },
    data: { entryId: result.entry.id, status: 'confirmed' },
  });
  const bal = await computeBalance(env.prisma);
  return { ok: true, duplicate: result.duplicate, kind, entry: result.entry, balance: bal ? bal.balance.toString() : null };
}

export async function cancelTreasuryEntryRequest(
  env: CommandEnv,
  p: { pendingId: string; actorDiscordId: string },
): Promise<{ ok: true; alreadyRecorded: boolean } | Refusal> {
  const row = await env.prisma.discordTreasuryPending.findUnique({ where: { id: p.pendingId } });
  if (!row) return refuse('not_found', 'Cette demande est introuvable ou trop ancienne.');
  if (row.actorDiscordId !== p.actorDiscordId) return refuse('not_yours', 'Seul l’auteur de la commande peut annuler cette demande.');
  const done = await env.prisma.discordTreasuryPending.updateMany({
    where: { id: row.id, status: 'pending' },
    data: { status: 'cancelled', resolvedAt: env.now() },
  });
  if (done.count === 1) return { ok: true, alreadyRecorded: false };
  const fresh = await env.prisma.discordTreasuryPending.findUnique({ where: { id: row.id } });
  return { ok: true, alreadyRecorded: fresh?.status === 'confirmed' };
}

async function closeAs(env: CommandEnv, id: string, status: 'refused' | 'expired', now: Date): Promise<void> {
  await env.prisma.discordTreasuryPending.updateMany({
    where: { id, status: { in: ['pending', 'confirmed'] }, entryId: null },
    data: { status, resolvedAt: now },
  });
}

/**
 * Suggestions de la saisie assistée « catégorie » : seulement pour un utilisateur autorisé à utiliser la commande, sans débit
 * de limite (une frappe = une requête), et JAMAIS d'erreur détaillée (liste vide en cas de doute).
 */
export async function categoryChoices(
  env: CommandEnv,
  p: { command: string; discordId: string; query: string },
): Promise<{ name: string; value: string }[]> {
  if (p.command !== 'recette' && p.command !== 'decaissement') return [];
  const auth = await authorizeCommand(env, p.command, p.discordId, { fresh: false, countRate: false });
  if (!auth.ok) return [];
  const q = categoryKey(p.query);
  const list = await listCategories(env.prisma, { direction: p.command === 'recette' ? 'IN' : 'OUT' });
  return list
    .filter((c) => q === '' || categoryKey(c.name).includes(q))
    .slice(0, 25)
    .map((c) => ({ name: c.name.slice(0, 100), value: c.id }));
}
