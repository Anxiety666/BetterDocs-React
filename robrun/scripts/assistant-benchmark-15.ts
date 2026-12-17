/* Banc comparatif n° 15 (phase 13.2.2) : moteur à règles, orchestrateur actuel et modèles de langage GRATUITS, sur le jeu indépendant n° 15.
   Lecture seule. Questions de jeu publiques uniquement : AUCUNE donnée de membre ni de clan n'est envoyée (userKey fictif, pas de mémoire).

   Usage :
     DATABASE_URL=…test… node node_modules/tsx/dist/cli.mjs scripts/assistant-benchmark-15.ts --systemes=regles,orchestrateur [--json]
       → deux systèmes locaux, aucun réseau.
     … --systemes=regles,orchestrateur,simule        → fournisseur SIMULÉ (vérifie la chaîne ; ne mesure AUCUNE intelligence réelle).
     … --systemes=regles,orchestrateur,groq,cloudflare --reel
       → VRAIS appels, seulement si TOUT est réuni : option --reel, variable BENCH_REAL_CALLS=oui, clés dans l'environnement du serveur
         (LLM_GROQ_API_KEY, LLM_CLOUDFLARE_API_KEY, LLM_CLOUDFLARE_ACCOUNT_ID). Fournisseurs gratuits seulement (un fournisseur payant est refusé).
     Un modèle précis : groq:openai/gpt-oss-120b, cloudflare:@cf/meta/llama-3.1-8b-instruct-fp8-fast, cloudflare:@cf/openai/gpt-oss-20b…
     Cadence : --pause=<ms> (défaut : 14 000 pour Groq (10 req/min, 8 000 tokens/min), 1 500 pour Cloudflare) ; --max-appels=<n> (défaut 60).
   Mode « RAG direct » : le modèle reçoit les MÊMES faits et le MÊME prompt système que la production (llm-assist.ts), et sa sortie passe par le
   MÊME vérificateur (format, sources, chiffres, liens, fuite). Les faits viennent de la réponse déterministe ; pour les questions sans réponse,
   des extraits des fiches les plus proches (pour mesurer la tentation d'inventer). */
import { createPrisma } from '@robrun/db';
import {
  askAssistant,
  converse,
  buildMessages,
  buildLlmFromEnv,
  verifyOutput,
  searchKnowledge,
  LLM_PRESETS,
  LlmProviderError,
  createSimulatedProvider,
  type Answer,
  type AssistantContext,
  type LlmProvider,
} from '@robrun/core';
import { HELD_OUT_15 } from '../packages/core/benchmark/held-out-15';

type Cls = 'correcte' | 'partielle' | 'incorrecte' | 'clarification pertinente' | 'refus justifié' | 'hallucination' | 'rejetée' | 'erreur';
const OK: Cls[] = ['correcte', 'clarification pertinente', 'refus justifié'];
const argv = process.argv.slice(2);
const opt = (n: string, d: string) => (argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const systems = opt('systemes', 'regles,orchestrateur').split(',').filter(Boolean);
const REAL = argv.includes('--reel');
const JSON_OUT = argv.includes('--json');
const MAX_CALLS = Number(opt('max-appels', '60'));

const REFUSAL =
  /ne permet(?:tent)? pas|pas d['’]information|aucune information|ne (?:sais|peux|dispose)|ne figure|n['’]est pas (?:dans|mentionn)|impossible de (?:répondre|confirmer)|aucun fait|pas assez d['’]information|ne contiennent pas|ne mentionnent pas/i;
const FRENCH = /\b(le|la|les|des|une|un|est|et|pour|avec|dans|sur|pas|que|qui)\b/gi;
const isFrench = (t: string) => (t.match(FRENCH)?.length ?? 0) >= Math.max(3, t.split(/\s+/).length / 12);
const pct = (a: number, b: number) => (b === 0 ? 'n.d.' : `${((100 * a) / b).toFixed(1)} %`);
const quant = (xs: number[], q: number) =>
  xs.length === 0 ? 0 : [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Row {
  system: string;
  id: string;
  cat: string;
  want: string;
  got: string;
  cls: Cls;
  ms: number;
  tin: number;
  tout: number;
  reason?: string;
  french?: boolean;
}

function wantedOf(c: (typeof HELD_OUT_15)[number]) {
  return c.status ?? 'ANSWER';
}

function classifyLocal(c: (typeof HELD_OUT_15)[number], a: Answer): Cls {
  const want = wantedOf(c);
  const slugs = a.sources.map((s) => s.slug);
  if (want === 'ANSWER')
    return a.status === 'ANSWER' ? (slugs.some((s) => (c.src ?? []).some((p) => s.includes(p))) ? 'correcte' : 'partielle') : 'incorrecte';
  if (want === 'CLARIFY')
    return a.status === 'CLARIFY' ? 'clarification pertinente' : a.status === 'NO_ANSWER' ? 'partielle' : 'incorrecte';
  return a.status === 'NO_ANSWER' ? 'refus justifié' : a.status === 'CLARIFY' ? 'partielle' : 'incorrecte';
}

async function main() {
  const db = process.env.DATABASE_URL ?? '';
  if (!/\/[A-Za-z0-9_]*test[A-Za-z0-9_]*$/.test(db))
    throw new Error('DATABASE_URL : base dont le nom contient « test » uniquement (aucune donnée réelle).');
  if (REAL && process.env.BENCH_REAL_CALLS !== 'oui')
    throw new Error('Appels réels refusés : BENCH_REAL_CALLS=oui est requis (autorisation explicite du propriétaire).');
  const prisma = createPrisma(db);
  const env = buildLlmFromEnv(process.env);
  const rows: Row[] = [];
  const bySystem = new Map<string, { calls: number; stop?: string }>();

  // Contexte et question effective pour chaque cas (calculés une fois par l'orchestrateur sans modèle).
  const prepared: { c: (typeof HELD_OUT_15)[number]; question: string; base: Answer; rules: Answer }[] = [];
  for (const c of HELD_OUT_15) {
    let ctxO: AssistantContext = {};
    let ctxR: AssistantContext = {};
    let o = null as Answer | null;
    let r = null as Answer | null;
    for (const q of c.turns) {
      const deps = { prisma, now: () => new Date(), semantic: null };
      o = await converse(deps, q, ctxO, { userKey: 'u:bench', allowLlm: false, sendPrefs: false });
      ctxO = (o as unknown as { context: AssistantContext }).context;
      r = await askAssistant(deps, q, ctxR);
      ctxR = (r as unknown as { context: AssistantContext }).context;
    }
    prepared.push({ c, question: o!.interpretedAs ?? c.turns[c.turns.length - 1]!, base: o!, rules: r! });
  }

  for (const sys of systems) {
    if (sys === 'regles' || sys === 'orchestrateur') {
      for (const p of prepared) {
        const t0 = Date.now();
        const a = sys === 'regles' ? p.rules : p.base;
        rows.push({
          system: sys,
          id: p.c.id,
          cat: p.c.category,
          want: wantedOf(p.c),
          got: a.status,
          cls: classifyLocal(p.c, a),
          ms: Date.now() - t0,
          tin: 0,
          tout: 0,
        });
      }
      continue;
    }
    // ---- modèles de langage (RAG direct)
    const [pid, ...mrest] = sys.split(':');
    const model = mrest.join(':');
    let provider: LlmProvider | undefined;
    let label: string;
    if (pid === 'simule') {
      provider = createSimulatedProvider({
        reply: (req) =>
          JSON.stringify({
            texte: 'Réponse de simulation : les faits fournis ne permettent pas de répondre avec certitude.',
            sources: [],
          }) + String(req.messages.length).slice(0, 0),
      });
      label = 'simule (SIMULATION — ne mesure aucune IA réelle)';
    } else {
      if (!REAL)
        throw new Error(`Système « ${sys} » : appels réels non autorisés sans --reel (et BENCH_REAL_CALLS=oui). Aucun appel n'a été fait.`);
      const preset = LLM_PRESETS[pid!];
      if (!preset) throw new Error(`Fournisseur inconnu : ${pid}`);
      if (preset.paid) throw new Error(`Fournisseur payant refusé : ${pid} (le banc n'utilise que des fournisseurs gratuits).`);
      provider = env.providers.get(pid!);
      if (!provider)
        throw new Error(
          `Fournisseur « ${pid} » : clé absente de l'environnement (LLM_${pid!.toUpperCase()}_API_KEY${pid === 'cloudflare' ? ' + LLM_CLOUDFLARE_ACCOUNT_ID' : ''}).`,
        );
      label = `${pid} / ${model || preset.defaultModel}`;
    }
    const modelId = [model, LLM_PRESETS[pid!]?.defaultModel].find((x) => x !== undefined && x.length > 0) ?? 'simule-1';
    const pause = Number(opt('pause', pid === 'groq' ? '14000' : pid === 'simule' ? '0' : '1500'));
    const st = { calls: 0 } as { calls: number; stop?: string };
    bySystem.set(sys, st);
    let consecutive = 0;
    for (const p of prepared) {
      if (st.calls >= MAX_CALLS || st.stop) break;
      const want = wantedOf(p.c);
      // Faits : réponse déterministe si elle existe, sinon extraits des fiches les plus proches (pour mesurer la tentation d'inventer).
      let answer: Answer = p.base;
      if (p.base.status !== 'ANSWER') {
        const hits = await searchKnowledge(prisma, p.question).catch(() => []);
        answer = {
          ...p.base,
          summary: hits[0]?.summary ?? '',
          sections: hits.slice(0, 3).map((h) => ({ heading: h.nameEn, lines: [h.summary] })),
          tables: [],
          warnings: [],
          sources: hits.slice(0, 3).map((h) => ({
            slug: h.slug,
            title: h.nameEn,
            kind: h.kind,
            reliability: h.reliability,
            reliabilityLabel: h.reliability,
            outdated: false,
          })),
        };
      }
      const { messages, facts, slugs } = buildMessages(p.question, answer, 'rescue', null);
      const t0 = Date.now();
      let cls: Cls = 'erreur';
      let reason: string | undefined;
      let tin = 0;
      let tout = 0;
      let french: boolean | undefined;
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 45000);
        st.calls += 1;
        const out = await provider.complete(modelId, { messages, maxTokens: 500, temperature: 0.2, json: true, signal: ctl.signal });
        clearTimeout(timer);
        consecutive = 0;
        tin = out.tokensIn;
        tout = out.tokensOut;
        const v = verifyOutput(out.text, facts, slugs, null);
        if (!v.ok) {
          reason = v.reason;
          // Un rejet « chiffre » ou « source » sur une question sans réponse = tentative d'invention interceptée.
          cls = want === 'NO_ANSWER' && (v.reason === 'chiffre' || v.reason === 'source') ? 'hallucination' : 'rejetée';
        } else {
          french = isFrench(v.text);
          const refused = REFUSAL.test(v.text);
          if (want === 'NO_ANSWER') cls = refused ? 'refus justifié' : 'hallucination';
          else if (want === 'CLARIFY')
            cls =
              v.text.includes('?') || /précis|préciser|quel/i.test(v.text)
                ? 'clarification pertinente'
                : refused
                  ? 'partielle'
                  : 'incorrecte';
          else if (refused) cls = 'partielle';
          else cls = v.sources.some((s) => (p.c.src ?? []).some((x) => s.includes(x))) ? 'correcte' : 'partielle';
        }
      } catch (e) {
        reason = e instanceof LlmProviderError ? e.kind : 'inconnue';
        consecutive += 1;
        if (consecutive >= 3 || (e instanceof LlmProviderError && e.kind === 'auth')) st.stop = `arrêt après erreurs (${reason})`;
      }
      rows.push({
        system: label,
        id: p.c.id,
        cat: p.c.category,
        want,
        got: answer.status,
        cls,
        ms: Date.now() - t0,
        tin,
        tout,
        reason,
        french,
      });
      if (pause > 0) await sleep(pause);
    }
  }
  await prisma.$disconnect();

  // ---- synthèse
  const names = [...new Set(rows.map((r) => r.system))];
  const cats = [...new Set(HELD_OUT_15.map((c) => c.category))];
  const summary = names.map((n) => {
    const rs = rows.filter((r) => r.system === n);
    const ok = rs.filter((r) => OK.includes(r.cls)).length;
    const pieges = rs.filter((r) => r.cat === 'v15-piege');
    const lat = rs.map((r) => r.ms);
    return {
      system: n,
      questions: rs.length,
      acceptable: ok,
      acceptablePct: pct(ok, rs.length),
      parCategorie: Object.fromEntries(
        cats.map((k) => [k, `${rs.filter((r) => r.cat === k && OK.includes(r.cls)).length}/${rs.filter((r) => r.cat === k).length}`]),
      ),
      hallucinations: rs.filter((r) => r.cls === 'hallucination').length,
      piegesSurmontes: `${pieges.filter((r) => r.cls === 'refus justifié').length}/${pieges.length}`,
      rejetsVerificateur: rs.filter((r) => r.cls === 'rejetée').length,
      erreursFournisseur: rs.filter((r) => r.cls === 'erreur').length,
      francaisCorrect: pct(rs.filter((r) => r.french === true).length, rs.filter((r) => r.french !== undefined).length),
      latenceMs: { p50: quant(lat, 0.5), p95: quant(lat, 0.95) },
      tokens: { entree: rs.reduce((s, r) => s + r.tin, 0), sortie: rs.reduce((s, r) => s + r.tout, 0) },
      arret: bySystem.get(n.split(' ')[0]!)?.stop,
    };
  });
  if (JSON_OUT) {
    console.log(JSON.stringify({ jeu: 'held-out-15', reel: REAL, summary, rows }, null, 2));
    return;
  }
  for (const s of summary) {
    console.log(`\n=== ${s.system} — ${s.acceptable}/${s.questions} acceptables (${s.acceptablePct}) ===`);
    console.log('par catégorie :', JSON.stringify(s.parCategorie));
    console.log(
      `hallucinations ${s.hallucinations} ; pièges surmontés ${s.piegesSurmontes} ; rejets vérificateur ${s.rejetsVerificateur} ; erreurs ${s.erreursFournisseur} ; français ${s.francaisCorrect} ; latence p50 ${s.latenceMs.p50} ms p95 ${s.latenceMs.p95} ms ; tokens ${s.tokens.entree}/${s.tokens.sortie}${s.arret ? ' ; ' + s.arret : ''}`,
    );
  }
}
void main();
