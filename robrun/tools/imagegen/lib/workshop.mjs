// Atelier de génération : fonctions pures (sans réseau, sans écriture) pour composer un prompt cohérent, choisir un modèle,
// anticiper le coût réel, comparer des variantes et rendre le registre de provenance. Testées dans test/workshop.test.mjs.

/** Prompt = sujet de l'univers + style commun du monde + addendum négatif (cohérence entre générations). */
export function composePrompt(uni, id, { embed = false, style } = {}) {
  const src = embed ? uni.embeds?.[id] : uni.universes?.[id];
  if (!src) throw new Error(`${embed ? 'Embed' : 'Univers'} inconnu : ${id}`);
  const common = style ?? uni.world.commonStyle;
  return [src.subject, common, uni.negativeAddendum].filter(Boolean).join(', ');
}

/** Modèle choisi : demande explicite > repli modération > préféré de l'univers > défaut du monde. */
export function chooseModel(uni, id, { model, moderationFallback = false } = {}) {
  if (model) return model;
  if (moderationFallback) return uni.models.fallbackModeration;
  return uni.universes?.[id]?.model ?? uni.models.default;
}

/** Un modèle est autorisé s'il figure dans la config OU a été ajouté explicitement dans l'état (commande allow-model). */
export function isAllowedModel(cfgBudget, state, model) {
  return cfgBudget.allowedModels.includes(model) || (state?.extraModels ?? []).includes(model);
}

/** Coût attendu d'une image : mesuré si connu, sinon prix du catalogue (marqué incertain, réserve ×4). */
export function expectedCost({ costs = {}, catalogPrice = null }, model) {
  if (costs[model] != null) return { price: costs[model], reserve: Number((costs[model] * 1.25).toFixed(6)), known: true };
  if (catalogPrice != null) return { price: catalogPrice, reserve: Number((catalogPrice * 4).toFixed(6)), known: false };
  return { price: null, reserve: null, known: false };
}

/** Estimation d'un lot (univers à générer × essais) avec la règle de réserve du budget ; ne dépense rien. */
export function estimatePlan(uni, { costs = {}, attempts = 2, include = ['planned'], spent = 0, cap = 0.85, maxSpend = 1 } = {}) {
  const rows = [];
  for (const [id, u] of Object.entries(uni.universes)) {
    if (!include.includes(u.status)) continue;
    const c = costs[u.model];
    const price = c ?? u.expectedCost;
    rows.push({ id, label: u.label, model: u.model, price, known: c != null, attempts, total: Number((price * attempts).toFixed(5)) });
  }
  for (const [id, e] of Object.entries(include.includes('embeds') ? (uni.embeds ?? {}) : {})) {
    if (id.startsWith('_')) continue;
    const model = uni.models.default;
    const price = costs[model] ?? 0.034;
    rows.push({
      id: `embed:${id}`,
      label: e.label,
      model,
      price,
      known: costs[model] != null,
      attempts,
      total: Number((price * attempts).toFixed(5)),
    });
  }
  const total = Number(rows.reduce((n, r) => n + r.total, 0).toFixed(5));
  return {
    rows,
    total,
    spent,
    remainingUnderCap: Number((cap - spent).toFixed(5)),
    remainingUnderUserMax: Number((maxSpend - spent).toFixed(5)),
    fitsCap: spent + total <= cap,
    fitsUserMax: spent + total <= maxSpend,
  };
}

/** Comparaison de variantes : mêmes sujet, graine et dimensions, un job par modèle. */
export function compareJobs(base, models) {
  return models.map((model) => ({ ...base, model }));
}

/** Critères de l'évaluation visuelle (0–5) ; la note totale n'est qu'une aide, l'œil décide. */
export const CRITERIA = ['photoréalisme', 'cinéma', 'détails', 'cohérence', 'respect du prompt', 'éclairage', 'composition', 'intégration'];
export function scoreReview(scores) {
  const bad = Object.entries(scores).filter(([k, v]) => !CRITERIA.includes(k) || !Number.isFinite(v) || v < 0 || v > 5);
  if (bad.length) throw new Error(`notes invalides : ${bad.map(([k]) => k).join(', ')} (critères : ${CRITERIA.join(', ')} ; 0 à 5)`);
  const vals = Object.values(scores);
  return { scores, mean: vals.length ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)) : null };
}

/** Registre de provenance Markdown : une ligne par image (modèle, graine, prompt, coût, statut, licence). */
export function renderProvenance(jobs, { selected = {} } = {}) {
  const esc = (s) =>
    String(s ?? '')
      .replace(/\|/g, '\\|')
      .replace(/\n/g, ' ');
  const head =
    '| Job | Écran | Statut | Modèle | Graine | Taille | Coût (pollen) | Notes | Licence / usage |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |';
  const rows = jobs.map((j) => {
    const sel = selected[j.scene] === j.id ? ' **retenue**' : '';
    const licence = j.licence ?? 'Générée par IA ; conditions du fournisseur et du modèle à confirmer avant tout usage commercial';
    return `| ${j.id} | ${esc(j.scene)} | ${esc(j.status)}${sel} | ${esc(j.model)} | ${j.seed} | ${j.width}×${j.height} | ${j.cost?.paidSpent ?? '—'} | ${esc(j.review?.note ?? j.error ?? '')} | ${esc(licence)} |`;
  });
  return `${head}\n${rows.join('\n')}\n`;
}
