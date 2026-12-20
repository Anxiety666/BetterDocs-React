#!/usr/bin/env node
// Outil permanent de génération d'illustrations EL ZOBIUM (développement uniquement ; jamais importé par le site ni le bot).
//   node imagegen/cli.mjs models [--provider=pollinations]
//   node imagegen/cli.mjs add --scene=login [--provider=] [--model=] [--seed=] [--count=1]
//   node imagegen/cli.mjs run [--confirm-paid] [--max=3]        # traite la file, respecte les quotas, s'arrête seul
//   node imagegen/cli.mjs run --paid-budget [--max=1]            # modèles payants de config.budget.allowedModels, budget plafonné et mesuré
//   node imagegen/cli.mjs spend                                   # dépenses mesurées
//   node imagegen/cli.mjs status | history | review
//   node imagegen/cli.mjs plan [--attempts=2] [--embeds]         # coût anticipé de la généralisation (aucun appel, aucune dépense)
//   node imagegen/cli.mjs add --universe=<id> | --embed=<id> [--model=] [--moderation-fallback] [--seed=] [--count=]  # prompt composé depuis universes.json
//   node imagegen/cli.mjs compare --universe=<id> --models=a,b,c [--seed=]   # mêmes sujet et graine, un job par modèle, coût total affiché
//   node imagegen/cli.mjs rate --job=<id> --scores=photoréalisme:4,cinéma:5,… [--note=""]   # évaluation visuelle consignée
//   node imagegen/cli.mjs allow-model --model=<id> --reason="…"  # autorise explicitement un autre modèle payant (consigné dans budget.json)
//   node imagegen/cli.mjs provenance                              # registre assets/illustrations/PROVENANCE.md
//   node imagegen/cli.mjs retry --job=<id> [--note="raison"]    # régénère (nouvelle graine) ; l'ancien reste conservé
//   node imagegen/cli.mjs pick --job=<id> [--replace]           # copie l'image retenue dans assets/illustrations/originaux/<scène>.<ext>
// Aucune dépense automatique : les fournisseurs payants exigent --confirm-paid ; crédits épuisés (402) = arrêt immédiat.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALTERNATIVES, DIR, ORIGINALS, loadQueue, log, readHistory, saveQueue } from './lib/store.mjs';
import { AuthRequired, OutOfCredits, PROVIDERS, RateLimit, Unavailable } from './lib/providers.mjs';
import { inspect } from './lib/quality.mjs';
import { checkQuest, questDelta, questLedger, questPrice, questSpent, readQuestLedger, reconcileQuest } from './lib/quest.mjs';
import { checkBudget, learnCost, ledger, readLedger, readState, spentSoFar } from './lib/budget.mjs';
import {
  CRITERIA,
  chooseModel,
  compareJobs,
  composePrompt,
  estimatePlan,
  expectedCost,
  isAllowedModel,
  renderProvenance,
  scoreReview,
} from './lib/workshop.mjs';
import { spawnSync } from 'node:child_process';
import {
  addJobToBatch,
  checkBatchBudget,
  classifyFailure,
  createBatch,
  ensureBatches,
  mustStopAfterFailure,
  quarantineLegacy,
  recordBatchSpend,
  selectRunnable,
} from './lib/batch.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(here, 'imagegen.config.json'), 'utf8'));
const scenes = JSON.parse(fs.readFileSync(path.join(here, 'prompts.json'), 'utf8'));
const universes = JSON.parse(fs.readFileSync(path.join(here, 'universes.json'), 'utf8'));
const budgetCfg = () => ({ ...cfg.budget, allowedModels: [...cfg.budget.allowedModels, ...(readState()?.extraModels ?? [])] });
const [cmd = 'status', ...rest] = process.argv.slice(2);
const arg = (n, d) => (rest.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const flag = (n) => rest.includes(`--${n}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();

const promptFor = (scene) => `${scenes.scenes[scene].subject}, ${scenes.scenes[scene].style ?? scenes.style}`;
const q = loadQueue();
q.providers ??= {};
ensureBatches(q);
if (quarantineLegacy(q) > 0) saveQueue(q); // tâches sans lot : inactives, jamais relancées
const newId = () => `j${String(q.jobs.length + 1).padStart(3, '0')}`;

async function main() {
  switch (cmd) {
    case 'models': {
      const ids = arg('provider', '') ? [arg('provider', '')] : Object.keys(PROVIDERS);
      for (const id of ids) {
        const p = PROVIDERS[id];
        console.log(`${id}${p.paid ? ' (PAYANT)' : ''} — ${p.note}`);
        try {
          console.log(`  modèles : ${(await p.models()).join(', ')}`);
        } catch (e) {
          console.log(`  modèles : indisponible (${e.message})`);
        }
      }
      return;
    }
    case 'balance': {
      const b = await PROVIDERS.pollinations.balance();
      return console.log(`Solde Pollinations : palier gratuit ${b.tier} pollen, payant ${b.paid} pollen (total ${b.total}).`);
    }
    case 'spend': {
      const st = readState();
      const b = await PROVIDERS.pollinations.balance();
      const rows = readLedger();
      for (const r of rows)
        console.log(`${r.at} ${r.job} ${r.model} attendu ${r.expected} mesuré ${r.measured}${r.error ? ` (${r.error})` : ''}`);
      const spent = st ? spentSoFar(st, b.paid) : 0;
      console.log(
        `Dépense cumulée mesurée : ${spent} pollen sur ${cfg.budget.maxSpendPollen} autorisé (marge de sécurité ${cfg.budget.safetyMarginPollen}) ; solde payant actuel ${b.paid} ; recharge automatique : ${cfg.budget.autoTopUp}.`,
      );
      return;
    }
    case 'quest-plan': {
      // Lecture seule : modèles compatibles Quest (non paid_only), prix par mégapixel, soldes séparés.
      const b = await PROVIDERS.pollinations.balance();
      const spent = questSpent(readQuestLedger());
      console.log(
        `Soldes : Quest (palier) ${b.tier} · payant ${b.paid} · dépensé Quest ${spent}/${cfg.questBudget.maxSpendPollen} · clé Quest seule (vérifiée en direct) : ${(await PROVIDERS.pollinations.keyInfo()).questPollenOnly}`,
      );
      for (const m of (await PROVIDERS.pollinations.catalog()).filter((x) => !x.community && !x.paid_only)) {
        let p = 'tarif variable';
        try {
          p = `${questPrice(m)} /MP`;
        } catch {}
        console.log(
          `${m.name} · ${p} · ${m.per_user_rpm ?? '?'} req/min${cfg.questBudget.allowedModels.includes(m.name) ? ' · autorisé' : ''}`,
        );
      }
      return;
    }
    case 'quest-reconcile': {
      // Lecture seule : contrôle du journal Quest contre les soldes réels.
      const live = await PROVIDERS.pollinations.balance();
      const r = reconcileQuest(readQuestLedger(), live);
      console.log(JSON.stringify({ ...r, soldeQuestReel: live.tier, soldePayantReel: live.paid }, null, 2));
      if (!r.ok) process.exit(5);
      return;
    }
    case 'quest-one': {
      // Une seule génération, soldes relus avant ET après, arrêt si le solde payant baisse. Refus sans clé Quest seule déclarée.
      const model = arg('model', '');
      const width = Number(arg('width', '1024'));
      const height = Number(arg('height', '1024'));
      const mp = Math.max(1, Math.ceil((width * height) / 1e6 - 1e-9));
      const file = arg('prompt-file', '');
      const outPath = arg('out', '');
      if (!model || !file || !outPath) throw new Error('--model, --prompt-file et --out sont obligatoires');
      const qcfg = { ...cfg.questBudget, stageMaxPollen: Number(arg('stage-max', cfg.questBudget.stageMaxPollen)) };
      const prov = PROVIDERS.pollinations;
      const entry = (await prov.catalog()).find((x) => x.name === model);
      const keyInfo = await prov.keyInfo();
      const before = await prov.balance();
      const rows = readQuestLedger();
      const learned = rows.filter((r) => r.model === model && r.mp === mp && r.tierSpent > 0).at(-1)?.tierSpent;
      const stage = arg('stage', '');
      const stageSpent = questSpent(rows.filter((r) => r.stage === stage && stage));
      const plan = checkQuest({
        qcfg,
        keyInfo,
        entry,
        model,
        before,
        spent: questSpent(rows),
        stageSpent: stage ? stageSpent : undefined,
        mp,
        learned,
      });
      console.log(
        `Quest OK : prix ${plan.price}, réserve ${plan.reserve}, plafond ${plan.cap} ; avant : Quest ${before.tier}, payant ${before.paid}`,
      );
      if (flag('dry')) return;
      const prompt = fs.readFileSync(file, 'utf8').trim();
      const seed = Number(arg('seed', '1'));
      let out = null;
      let err = null;
      try {
        out = await prov.generate({ prompt, width, height, seed, model, paidModel: true });
      } catch (e) {
        err = e;
      }
      const after = await prov.balance();
      const d = questDelta(before, after);
      questLedger({
        model,
        mp,
        seed,
        expected: plan.price,
        tierSpent: d.tierSpent,
        paidSpent: d.paidSpent,
        tierBefore: before.tier,
        tierAfter: after.tier,
        paidBefore: before.paid,
        paidAfter: after.paid,
        error: err?.name,
        stage: arg('stage', '') || undefined,
        label: arg('label', '') || undefined,
        out: path.basename(outPath),
      });
      if (!d.ok) {
        console.error(`ALERTE : le solde PAYANT a baissé de ${d.paidSpent}. Arrêt immédiat, plus aucun appel.`);
        process.exit(4);
      }
      if (err) throw err;
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, out.buffer);
      console.log(
        `Généré ${outPath} (${(out.buffer.length / 1024).toFixed(0)} Ko) · Quest −${d.tierSpent} · payant −${d.paidSpent} · Quest restant ${after.tier}`,
      );
      return;
    }
    case 'catalog': {
      const rows = (await PROVIDERS.pollinations.catalog()).filter((m) => !m.community);
      for (const m of rows.sort((a, b) => Number(a.paid_only) - Number(b.paid_only)))
        console.log(
          `${m.paid_only ? 'PAYANT ' : 'gratuit'} ${m.flat_rate ? 'forfait' : 'conso  '} ${String(m.pricing?.completionImageTokens ?? '?').padEnd(12)} ${m.health?.status?.padEnd(8)} ${m.name}`,
        );
      return;
    }
    case 'plan': {
      const st = readState();
      const b = await PROVIDERS.pollinations.balance().catch(() => null);
      const spent = st && b ? spentSoFar(st, b.paid) : readLedger().reduce((n, r) => n + (r.measured ?? 0), 0);
      const include = flag('embeds') ? ['planned', 'embeds'] : ['planned'];
      const p = estimatePlan(universes, {
        costs: st?.costs,
        attempts: Number(arg('attempts', '2')),
        include,
        spent,
        cap: cfg.budget.maxSpendPollen - cfg.budget.safetyMarginPollen,
        maxSpend: cfg.budget.maxSpendPollen,
      });
      for (const r of p.rows)
        console.log(
          `${r.id.padEnd(16)} ${r.model.padEnd(34)} ${r.price}${r.known ? ' (mesuré)' : ' (estimé)'} × ${r.attempts} = ${r.total}`,
        );
      console.log(
        `Total anticipé : ${p.total} pollen. Déjà dépensé : ${p.spent}. Reste sous le plafond effectif : ${p.remainingUnderCap} ; sous le plafond autorisé : ${p.remainingUnderUserMax}.`,
      );
      console.log(
        p.fitsUserMax
          ? p.fitsCap
            ? 'Rentre dans le budget.'
            : 'Dépasse la marge de sécurité : arrêt probable, nouvel accord nécessaire.'
          : 'DÉPASSE le budget autorisé : aucun lancement sans nouvelle autorisation.',
      );
      return;
    }
    case 'allow-model': {
      const model = arg('model', '');
      const reason = arg('reason', '');
      if (!model || reason.length < 10) throw new Error('--model=<id> et --reason="…" (≥ 10 caractères) requis');
      const st = readState();
      if (!st) throw new Error("budget non initialisé (lancer d'abord une génération budgétée)");
      st.extraModels = [...new Set([...(st.extraModels ?? []), model])];
      st.extraModelsLog = [...(st.extraModelsLog ?? []), { model, reason, at: new Date().toISOString() }];
      fs.writeFileSync(path.join(DIR, 'budget.json'), `${JSON.stringify(st, null, 2)}\n`);
      log({ event: 'model_allowed', model, reason });
      return console.log(`${model} autorisé pour le budget payant. Son coût reste vérifié avant chaque appel (catalogue puis mesure).`);
    }
    case 'compare': {
      const id = arg('universe', arg('scene', ''));
      const models = arg('models', '').split(',').filter(Boolean);
      if (!id || models.length < 2) throw new Error('--universe=<id> --models=a,b[,c…] (au moins deux)');
      const st = readState();
      const seed = Number(arg('seed', String(3000 + q.jobs.length)));
      const uni = universes.universes[id];
      if (!uni) throw new Error(`Univers inconnu : ${id}`);
      const base = {
        scene: id,
        provider: 'pollinations',
        seed,
        width: uni.size[0],
        height: uni.size[1],
        prompt: composePrompt(universes, id),
        status: 'pending',
        attempts: 0,
        nextAt: 0,
        createdAt: new Date().toISOString(),
        comparison: `cmp-${Date.now()}`,
      };
      let total = 0;
      for (const j of compareJobs(base, models)) {
        const e = expectedCost({ costs: st?.costs }, j.model);
        total += e.price ?? 0;
        const job = { ...j, id: newId() };
        q.jobs.push(job);
        log({
          event: 'job_added',
          job: job.id,
          scene: id,
          provider: job.provider,
          model: job.model,
          seed,
          prompt: job.prompt,
          comparison: job.comparison,
        });
        console.log(
          `Ajouté ${job.id} : ${id} / ${job.model} / graine ${seed} — coût attendu ${e.price ?? 'inconnu'}${e.known ? ' (mesuré)' : ' (estimé : réserve ×4)'}`,
        );
      }
      saveQueue(q);
      return console.log(
        `Comparaison planifiée, coût anticipé ≈ ${Number(total.toFixed(5))} pollen. Rien n'est lancé : « run --paid-budget » après accord.`,
      );
    }
    case 'rate': {
      const job = q.jobs.find((j) => j.id === arg('job', ''));
      if (!job) throw new Error('--job=<id> introuvable');
      const scores = Object.fromEntries(
        arg('scores', '')
          .split(',')
          .filter(Boolean)
          .map((kv) => {
            const [k, v] = kv.split(':');
            return [k, Number(v)];
          }),
      );
      job.review = { ...scoreReview(scores), note: arg('note', ''), at: new Date().toISOString(), criteria: CRITERIA };
      log({ event: 'rated', job: job.id, mean: job.review.mean });
      saveQueue(q);
      return console.log(`${job.id} : moyenne ${job.review.mean}/5 (critères : ${Object.keys(scores).join(', ')}).`);
    }
    case 'provenance': {
      const selected = {};
      for (const j of q.jobs) if (j.status === 'selected') selected[j.scene] = j.id;
      const out = path.join(DIR, '../PROVENANCE.md');
      fs.writeFileSync(
        out,
        `# Provenance des images générées\n\nImages produites par IA (jamais des captures officielles ROB RUN). Registre régénéré par \`node imagegen/cli.mjs provenance\`. La colonne licence reste « à confirmer » tant que les conditions d'usage du fournisseur et du modèle n'ont pas été relues pour l'usage prévu.\n\n${renderProvenance(q.jobs, { selected })}`,
      );
      return console.log(`Registre écrit : ${path.relative(process.cwd(), out)} (${q.jobs.length} lignes).`);
    }
    case 'add': {
      const universeId = arg('universe', '') || arg('embed', '');
      const isEmbed = Boolean(arg('embed', ''));
      const scene = arg('scene', universeId);
      let s = scenes.scenes[scene];
      if (universeId) {
        const src = isEmbed ? universes.embeds?.[universeId] : universes.universes?.[universeId];
        if (!src) throw new Error(`Univers/embed inconnu : ${universeId}`);
        s = { width: src.size[0], height: src.size[1], composed: composePrompt(universes, universeId, { embed: isEmbed }) };
      }
      if (!s)
        throw new Error(
          `Scène inconnue : ${scene} (connues : ${Object.keys(scenes.scenes).join(', ')} ; univers : ${Object.keys(universes.universes).join(', ')})`,
        );
      const provider = arg('provider', universeId ? 'pollinations' : cfg.providerOrder[0]);
      if (!PROVIDERS[provider]) throw new Error(`Fournisseur inconnu : ${provider}`);
      const count = Number(arg('count', '1'));
      const base = Number(arg('seed', String(1000 + q.jobs.length * 7)));
      for (let i = 0; i < count; i++) {
        const job = {
          id: newId(),
          scene,
          provider,
          model: universeId
            ? chooseModel(universes, universeId, { model: arg('model', ''), moderationFallback: flag('moderation-fallback') })
            : arg('model', cfg.providers[provider].defaultModel),
          seed: base + i,
          width: s.width,
          height: s.height,
          prompt: s.composed ?? promptFor(scene),
          ...(isEmbed ? { kind: 'embed' } : {}),
          status: 'pending',
          attempts: 0,
          nextAt: 0,
          createdAt: new Date().toISOString(),
        };
        q.jobs.push(job);
        if (arg('batch', '')) addJobToBatch(q, arg('batch', ''), job.id);
        log({
          event: 'job_added',
          job: job.id,
          scene,
          provider,
          model: job.model,
          seed: job.seed,
          prompt: job.prompt,
          batch: arg('batch', '') || undefined,
        });
        const est = expectedCost({ costs: readState()?.costs }, job.model);
        console.log(
          `Ajouté ${job.id} : ${scene} / ${provider} / ${job.model} / graine ${job.seed} — coût attendu ${est.price ?? 'inconnu'}${est.known ? ' (mesuré)' : ''}`,
        );
      }
      return saveQueue(q);
    }
    case 'batch-create': {
      const ids = arg('jobs', '').split(',').filter(Boolean);
      const b = createBatch(q, { label: arg('label', ''), maxSpendPollen: arg('max', ''), jobIds: ids });
      log({ event: 'batch_created', batch: b.id, label: b.label, max: b.maxSpendPollen, jobs: b.jobIds });
      saveQueue(q);
      return console.log(
        `Lot ${b.id} « ${b.label} » : budget ${b.maxSpendPollen} pollen, tâches ${b.jobIds.join(', ') || '(aucune)'}. Rien n'est lancé : « run --batch=${b.id} --paid-budget » après accord.`,
      );
    }
    case 'batch-add': {
      addJobToBatch(q, arg('batch', ''), arg('job', ''));
      saveQueue(q);
      return console.log(`${arg('job', '')} ajoutée au lot ${arg('batch', '')}.`);
    }
    case 'batch-list': {
      for (const b of Object.values(q.batches))
        console.log(`${b.id} ${b.status} « ${b.label} » budget ${b.maxSpendPollen} dépensé ${b.spentPollen} — ${b.jobIds.join(', ')}`);
      return;
    }
    case 'batch-close': {
      const b = q.batches[arg('batch', '')];
      if (!b) throw new Error('lot inconnu');
      b.status = 'closed';
      saveQueue(q);
      return console.log(`Lot ${b.id} fermé.`);
    }
    case 'run': {
      const confirmPaid = flag('confirm-paid');
      const max = Number(arg('max', '3'));
      const batchId = arg('batch', '');
      const batch = ensureBatches(q)[batchId];
      let done = 0;
      for (const job of selectRunnable(q, batchId)) {
        if (done >= max) break;
        const prov = PROVIDERS[job.provider];
        const st = (q.providers[job.provider] ??= { strikes: 0, pausedUntil: 0, lastCall: 0 });
        const budgeted = job.provider === 'pollinations' && isAllowedModel(cfg.budget, readState(), job.model);
        if (!budgeted && cfg.providers[job.provider]?.disabled) {
          console.log(`${job.id}: ${job.provider} désactivé (${cfg.providers[job.provider].disabledReason ?? 'config'}) — ignoré`);
          continue;
        }
        if (budgeted && !flag('paid-budget')) {
          console.log(`${job.id}: ${job.model} est payant (budget autorisé) — ignoré sans --paid-budget`);
          continue;
        }
        if (prov.paid && !confirmPaid) {
          console.log(`${job.id}: fournisseur payant ${job.provider} — ignoré sans --confirm-paid`);
          continue;
        }
        if (st.pausedUntil > now()) {
          console.log(
            `${job.id}: ${job.provider} en pause jusqu'à ${new Date(st.pausedUntil).toLocaleTimeString('fr-FR')} (quota) — arrêt de ce fournisseur`,
          );
          continue;
        }
        if (job.nextAt > now()) {
          console.log(`${job.id}: prochaine tentative après ${new Date(job.nextAt).toLocaleTimeString('fr-FR')}`);
          continue;
        }
        const gap = cfg.providers[job.provider].minIntervalSec * 1000 - (now() - st.lastCall);
        if (gap > 0) await sleep(gap);
        let before = null;
        let planned = null;
        if (budgeted) {
          try {
            const entry = (await prov.catalog()).find((x) => x.name === job.model);
            before = await prov.balance();
            planned = checkBudget({
              cfg: budgetCfg(),
              model: job.model,
              entry,
              paidNow: before.paid,
              width: job.width,
              height: job.height,
            });
            checkBatchBudget(batch, planned.reserve);
            console.log(
              `${job.id}: budget OK — prix ${planned.price}${planned.learned ? ' (mesuré)' : ' (catalogue, réserve ×4)'}, réserve ${planned.reserve}, dépensé ${planned.spent}, plafond effectif ${planned.cap}`,
            );
          } catch (e) {
            job.status = 'blocked';
            job.error = e.message;
            console.log(`${job.id}: bloqué (aucune dépense) — ${e.message}`);
            continue;
          }
        } else if (prov.guard) {
          try {
            before = (await prov.guard(job, confirmPaid)).balance;
          } catch (e) {
            if (e instanceof AuthRequired) {
              st.pausedUntil = now() + 6 * 3600_000;
              console.log(`${job.id}: ${e.message}`);
              continue;
            }
            job.status = 'blocked';
            job.error = e.message;
            console.log(`${job.id}: bloqué — ${e.message}`);
            continue;
          }
        }
        job.attempts += 1;
        st.lastCall = now();
        try {
          const out = await prov.generate({ ...job, paidModel: budgeted });
          const ext = out.mime?.includes('png') ? 'png' : out.mime?.includes('webp') ? 'webp' : 'jpg';
          const report = await inspect(out.buffer, cfg.minQuality, job);
          fs.mkdirSync(ALTERNATIVES, { recursive: true });
          const file = path.join(ALTERNATIVES, `${job.scene}-${job.id}.${ext}`);
          fs.writeFileSync(file, out.buffer);
          Object.assign(job, {
            status: report.ok ? 'generated' : 'rejected',
            file: path.relative(path.resolve(DIR, '../../..'), file),
            quality: report,
            finishedAt: new Date().toISOString(),
          });
          st.strikes = 0;
          if (budgeted) {
            const after = await prov.balance();
            const delta = Number((before.paid - after.paid).toFixed(6));
            job.cost = { paidSpent: delta, priceExpected: planned.price };
            recordBatchSpend(batch, delta);
            ledger({
              job: job.id,
              scene: job.scene,
              model: job.model,
              seed: job.seed,
              expected: planned.price,
              measured: delta,
              paidBefore: before.paid,
              paidAfter: after.paid,
              cumulative: spentSoFar(readState(), after.paid),
            });
            const off = (Math.abs(delta - planned.price) / planned.price) * 100;
            const anomaly = planned.learned ? off > cfg.budget.tolerancePct : delta > planned.reserve || delta <= 0;
            if (anomaly) {
              console.error(
                `ALERTE : coût mesuré ${delta} hors prévision (attendu ${planned.price}, réserve ${planned.reserve}). Arrêt immédiat, rien d'autre n'est lancé.`,
              );
              log({ event: 'budget_anomaly', job: job.id, expected: planned.price, measured: delta });
              saveQueue(q);
              process.exit(5);
            }
            if (!planned.learned) {
              learnCost(job.model, delta, job.width, job.height);
              console.log(`${job.id}: coût réel de ${job.model} mesuré : ${delta} pollen (catalogue ${planned.price}).`);
            }
          } else if (before && prov.balance) {
            const after = await prov.balance().catch(() => null);
            job.cost = after
              ? { tierDelta: Number((after.tier - before.tier).toFixed(6)), paidDelta: Number((after.paid - before.paid).toFixed(6)) }
              : undefined;
            if (after && after.paid < before.paid) {
              console.error('ALERTE : le solde PAYANT a baissé. Arrêt immédiat.');
              log({ event: 'paid_balance_used', job: job.id, before, after });
              saveQueue(q);
              process.exit(4);
            }
          }
          fs.writeFileSync(
            path.join(ALTERNATIVES, `${job.scene}-${job.id}.json`),
            `${JSON.stringify({ ...job, licence: 'À confirmer auprès du fournisseur', note: 'Image générée par IA, jamais une capture officielle ROB RUN.' }, null, 2)}\n`,
          );
          log({
            event: report.ok ? 'generated' : 'rejected',
            job: job.id,
            scene: job.scene,
            provider: job.provider,
            model: job.model,
            seed: job.seed,
            quality: report,
          });
          console.log(
            `${job.id}: ${job.status} ${report.width}×${report.height} ${(report.bytes / 1024).toFixed(0)} Ko${report.ok ? '' : ` — ${report.problems.join('; ')}`}`,
          );
          done += 1;
        } catch (e) {
          if (budgeted) {
            const after = await prov.balance().catch(() => null);
            const delta = after ? Number((before.paid - after.paid).toFixed(6)) : null;
            ledger({ job: job.id, model: job.model, error: e.name, expected: planned.price, measured: delta, note: 'échec de génération' });
            if (delta) recordBatchSpend(batch, delta);
            if (mustStopAfterFailure(delta)) {
              console.error(`ARRÊT : échec avec débit ou débit incertain (${delta}). Aucune autre génération.`);
              job.status = 'failed';
              job.error = e.message;
              saveQueue(q);
              process.exit(5);
            }
            // Requête refusée (modération 422…) : solde relu, aucune facturation constatée, mais la tâche devient inactive :
            // jamais de nouvel essai automatique (une nouvelle tâche explicite dans un lot est nécessaire).
            if (classifyFailure(e).moderation) {
              job.status = 'refused';
              job.error = e.message;
              log({ event: 'refused', job: job.id, batch: batchId, measuredDelta: delta });
              console.log(
                `${job.id}: refusée par le fournisseur (solde relu, débit constaté ${delta}) — tâche inactive, aucun nouvel essai automatique.`,
              );
              saveQueue(q);
              continue;
            }
          }
          log({ event: 'error', job: job.id, kind: e.name, message: e.message });
          if (e instanceof OutOfCredits) {
            job.status = 'blocked';
            job.error = e.message;
            saveQueue(q);
            console.error(`ARRÊT : ${e.message}. Aucune dépense automatique.`);
            process.exit(3);
          }
          if (e instanceof AuthRequired) {
            // Clé absente/invalide : inutile de réessayer tant qu'elle n'est pas renseignée (pause longue, aucune boucle).
            job.status = 'pending';
            job.attempts -= 1;
            st.pausedUntil = now() + 6 * 3600_000;
            console.log(`${job.id}: ${e.message}. ${job.provider} en pause 6 h (ajouter la clé puis relancer « run »).`);
          } else if (e instanceof RateLimit) {
            st.strikes += 1;
            job.status = 'waiting';
            job.nextAt = now() + Math.max((e.retryAfterSec ?? 45) * 1000, 60_000) * st.strikes;
            console.log(`${job.id}: limite fournisseur (${st.strikes}/${cfg.maxRateLimitStrikes}) — ${e.message.slice(0, 120)}`);
            if (st.strikes >= cfg.maxRateLimitStrikes) {
              st.pausedUntil = now() + cfg.rateLimitPauseMinutes * 60_000;
              console.log(
                `${job.provider} mis en pause ${cfg.rateLimitPauseMinutes} min : plus aucune tentative répétée (économie des ressources). Relancer plus tard avec « run ».`,
              );
            }
          } else {
            job.status = job.attempts >= cfg.maxAttempts ? 'failed' : 'waiting';
            job.nextAt = now() + 5 * 60_000;
            job.error = e.message;
            console.log(`${job.id}: ${e.name} — ${e.message}`);
          }
          if (job.attempts >= cfg.maxAttempts && job.status !== 'failed') {
            job.status = 'failed';
            job.error ??= 'nombre maximal de tentatives atteint';
          }
        }
        saveQueue(q);
      }
      saveQueue(q);
      return console.log(`Terminé : ${done} image(s) produite(s). Reprise possible (file persistante).`);
    }
    case 'retry': {
      const old = q.jobs.find((j) => j.id === arg('job', ''));
      if (!old) throw new Error('--job=<id> introuvable');
      const job = {
        ...old,
        id: newId(),
        seed: old.seed + 101,
        status: 'pending',
        attempts: 0,
        nextAt: 0,
        file: undefined,
        quality: undefined,
        error: undefined,
        retryOf: old.id,
        batchId: undefined,
        legacyStatus: undefined,
        note: arg('note', ''),
        createdAt: new Date().toISOString(),
      };
      q.jobs.push(job);
      log({ event: 'retry', job: job.id, retryOf: old.id, note: job.note, seed: job.seed });
      saveQueue(q);
      return console.log(`Régénération planifiée : ${job.id} (graine ${job.seed}) ; ${old.id} reste conservé.`);
    }
    case 'pick': {
      // Remplacement sans perte : l'ancien original, sa provenance et ses sorties optimisées sont archivés dans
      // assets/illustrations/versions/<scène>/<horodatage>/ ; rien n'est jamais détruit.
      const job = q.jobs.find((j) => j.id === arg('job', ''));
      if (!job?.file) throw new Error('--job=<id> sans fichier généré');
      const src = path.resolve(DIR, '../../..', job.file);
      const dest = path.join(ORIGINALS, `${job.scene}${path.extname(src)}`);
      const existing = fs.readdirSync(ORIGINALS).find((f) => path.parse(f).name === job.scene && f !== path.basename(src));
      if (existing && !flag('replace'))
        throw new Error(`${existing} existe déjà : --replace pour le remplacer (l'ancien est archivé, jamais détruit)`);
      if (existing) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const vdir = path.join(DIR, '../versions', job.scene, stamp);
        fs.mkdirSync(vdir, { recursive: true });
        fs.renameSync(path.join(ORIGINALS, existing), path.join(vdir, existing));
        const prov = path.join(DIR, `provenance-${job.scene}.json`);
        if (fs.existsSync(prov)) fs.copyFileSync(prov, path.join(vdir, `provenance-${job.scene}.json`));
        const pub = path.resolve(DIR, '../../../apps/web/public/scenes');
        for (const f of [`${job.scene}.webp`, `${job.scene}-tel.webp`])
          if (fs.existsSync(path.join(pub, f))) fs.copyFileSync(path.join(pub, f), path.join(vdir, f));
        log({ event: 'replaced', scene: job.scene, archivedIn: path.relative(path.resolve(DIR, '../../..'), vdir) });
        console.log(`Ancienne version archivée : ${path.relative(path.resolve(DIR, '../../..'), vdir)}`);
      }
      fs.copyFileSync(src, dest);
      fs.copyFileSync(src.replace(/\.[a-z]+$/, '.json'), path.join(DIR, `provenance-${job.scene}.json`));
      for (const o of q.jobs) if (o.scene === job.scene && o.status === 'selected') o.status = 'generated';
      job.status = 'selected';
      log({ event: 'picked', job: job.id, scene: job.scene });
      saveQueue(q);
      console.log(`Retenue : ${path.relative(ORIGINALS, dest)} (original conservé).`);
      if (flag('optimize')) {
        // Optimisation automatique (Sharp) : budget de poids et dimensions de l'outil, originaux jamais modifiés.
        const r = spawnSync(process.execPath, [path.join(here, '../illustrations.mjs')], { stdio: 'inherit', cwd: path.join(here, '..') });
        if (r.status !== 0)
          throw new Error("optimisation en échec (voir ci-dessus) : l'original est retenu mais les sorties web ne sont pas à jour");
      } else console.log('Suite : node illustrations.mjs (ou --optimize) puis node imagegen/verify.mjs');
      return;
    }
    case 'history':
      return readHistory()
        .slice(-30)
        .forEach((h) => console.log(JSON.stringify(h)));
    case 'review':
    case 'status':
    default: {
      for (const j of q.jobs)
        console.log(
          `${j.id} ${j.scene.padEnd(9)} ${j.provider}/${j.model} graine ${j.seed} — ${j.status}${j.attempts ? ` (essais ${j.attempts})` : ''}${j.quality ? ` ${j.quality.width}×${j.quality.height}${j.quality.ok ? '' : ` ✗ ${j.quality.problems.join('; ')}`}` : ''}${j.error ? ` — ${j.error.slice(0, 100)}` : ''}`,
        );
      for (const [p, s] of Object.entries(q.providers))
        console.log(
          `fournisseur ${p}: strikes ${s.strikes}${s.pausedUntil > now() ? `, en pause jusqu'à ${new Date(s.pausedUntil).toLocaleTimeString('fr-FR')}` : ''}`,
        );
      if (q.jobs.length === 0) console.log('File vide.');
    }
  }
}
main().catch((e) => {
  console.error(`Erreur : ${e.message}`);
  process.exit(1);
});
