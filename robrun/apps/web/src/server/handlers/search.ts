import 'server-only';
import {
  MAX_SEARCH_LENGTH,
  TROPHIES,
  identity,
  progression,
  listMembers,
  listUpcomingEvents,
  searchAcademy,
  searchKnowledge,
  trophyFinancial,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';

const query = z.object({ q: z.string().max(MAX_SEARCH_LENGTH).default('') }).strict();

export interface SearchResult {
  type: 'wiki' | 'operation' | 'member' | 'academy' | 'trophy' | 'cosmetic';
  title: string;
  subtitle: string;
  href: string;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * GET /api/search?q= — recherche universelle (hors pages du menu, filtrées côté client).
 * Chaque source n'est interrogée QUE si le lecteur détient son droit (recalculé à chaque appel) :
 * encyclopédie et Académie = `wiki.view`, opérations = `events.view` (visibilité par rôles du service), membres = `members.view`,
 * accomplissements et cosmétiques (catalogue public, jamais la progression de quelqu'un) = `profile.view` ; les éléments financiers, dérivés de
 * l'expérience complète ou secrets n'apparaissent jamais sans `contributions.view` (secrets : jamais).
 * Aucun identifiant Discord, aucune donnée financière, aucun détail de membre n'est renvoyé.
 */
export async function handleSearch(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['dashboard.view'],
    consider: ['wiki.view', 'events.view', 'members.view', 'profile.view', 'contributions.view'],
    userLimit: { name: 'search', limit: 90, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return apiError(400, 'requete_invalide', 'Requête invalide.');
  const q = parsed.data.q.trim();
  if (q.length < 2) return jsonResponse({ results: [] });
  const perms = g.ctx.permissions;
  const results: SearchResult[] = [];

  if (perms.has('wiki.view')) {
    const hits = await searchKnowledge(deps.prisma, q, { limit: 6 });
    for (const h of hits) {
      results.push({ type: 'wiki', title: h.nameFr ?? h.nameEn, subtitle: `Encyclopédie · ${h.kind}`, href: `/encyclopedie/${h.slug}` });
    }
  }
  if (perms.has('wiki.view')) {
    for (const m of (await searchAcademy(deps.prisma, q)).slice(0, 3)) {
      results.push({ type: 'academy', title: m.title, subtitle: 'Académie · module', href: `/academie/${m.slug}` });
    }
  }
  if (perms.has('profile.view')) {
    const words = fold(q).split(/\s+/).filter(Boolean);
    const full = perms.has('contributions.view');
    let n = 0;
    for (const t of TROPHIES) {
      if (n >= 3) break;
      if (t.secret || trophyFinancial(t) || (!full && progression.isXpDerivedMetric(t.metric))) continue;
      const hay = fold(`${t.name} ${t.category}`);
      if (words.every((w) => hay.includes(w))) {
        results.push({
          type: 'trophy',
          title: t.name,
          subtitle: `Accomplissement · ${t.category}`,
          href: '/progression?onglet=accomplissements',
        });
        n += 1;
      }
    }
    n = 0;
    for (const c of identity.OWN_COSMETICS) {
      if (n >= 3) break;
      if (c.secret || !(full || c.condition.kind === 'always')) continue;
      const hay = fold(c.label);
      if (words.every((w) => hay.includes(w))) {
        results.push({ type: 'cosmetic', title: c.label, subtitle: 'Cosmétique · atelier', href: '/profil/atelier' });
        n += 1;
      }
    }
  }
  if (perms.has('events.view')) {
    const words = fold(q).split(/\s+/).filter(Boolean);
    const events = await listUpcomingEvents(
      deps.prisma,
      {
        discordId: g.ctx.user.discordId,
        roleIds: g.ctx.roleIds,
        permissions: new Set([...perms].filter((p) => p !== 'events.update')),
        guildId: deps.config.guildId,
      },
      deps.now(),
      60,
    );
    for (const e of events) {
      const hay = fold(`${e.title} ${e.objective}`);
      if (words.every((w) => hay.includes(w))) {
        results.push({ type: 'operation', title: e.title, subtitle: 'Opération à venir', href: `/commandement/operations/${e.id}` });
        if (results.filter((r) => r.type === 'operation').length >= 4) break;
      }
    }
  }
  if (perms.has('members.view')) {
    const page = await listMembers(
      deps.prisma,
      { q: q.slice(0, MAX_SEARCH_LENGTH), status: 'present', usage: 'all', sort: 'discord', dir: 'asc', page: 1, pageSize: 5 },
      false,
    );
    for (const m of page.members) results.push({ type: 'member', title: m.displayName, subtitle: 'Membre', href: `/membres/${m.id}` });
  }
  return jsonResponse({ results });
}
