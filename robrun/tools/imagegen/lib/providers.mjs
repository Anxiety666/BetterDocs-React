// Fournisseurs de génération. Chaque fournisseur : { id, paid, models(), generate(req) }.
// Règles : aucune clé journalisée ; les fournisseurs payants exigent --confirm-paid ; 401/402 « crédits » arrêtent tout ;
// les limites de débit sont signalées (RateLimit) et jamais contournées. Les appels réseau passent par curl (proxy et certificats de l'environnement).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export class RateLimit extends Error {
  constructor(msg, retryAfterSec) {
    super(msg);
    this.name = 'RateLimit';
    this.retryAfterSec = retryAfterSec ?? null;
  }
}
export class OutOfCredits extends Error {
  constructor(msg) {
    super(msg);
    this.name = 'OutOfCredits';
  }
}
export class AuthRequired extends Error {
  constructor(msg) {
    super(msg);
    this.name = 'AuthRequired';
  }
}
export class Unavailable extends Error {
  constructor(msg) {
    super(msg);
    this.name = 'Unavailable';
  }
}

function curl(url, { method = 'GET', headers = {}, body, timeout = 180 } = {}) {
  const tmp = path.join(os.tmpdir(), `imagegen-${process.pid}-${Date.now()}.bin`);
  const args = ['-sS', '-m', String(timeout), '-X', method, '-o', tmp, '-w', '%{http_code} %{content_type}'];
  for (const [k, v] of Object.entries(headers)) args.push('-H', `${k}: ${v}`);
  if (body !== undefined) args.push('--data-binary', '@-');
  args.push(url);
  const r = spawnSync('curl', args, { encoding: 'utf8', input: body });
  const [code, type = ''] = (r.stdout ?? '').split(' ');
  const buf = fs.existsSync(tmp) ? fs.readFileSync(tmp) : Buffer.alloc(0);
  fs.rmSync(tmp, { force: true });
  return { status: Number(code) || 0, type, buf, err: r.stderr ?? '' };
}
const text = (r) => r.buf.toString('utf8').slice(0, 300);

function classify(r, provider) {
  if (r.status === 0)
    throw new Unavailable(`${provider} injoignable (${r.err.split('\n')[0] || 'réseau'}) : hôte non autorisé ou réseau coupé`);
  if (r.status === 429) throw new RateLimit(`${provider}: limite de débit`, 60);
  if (r.status === 402) {
    if (/FREE_LIMIT|every \d+ seconds|Retry after/i.test(text(r))) throw new RateLimit(`${provider}: ${text(r)}`, 45);
    throw new OutOfCredits(`${provider}: crédits épuisés ou paiement requis (${text(r)})`);
  }
  if (r.status === 401 || r.status === 403)
    throw new AuthRequired(`${provider}: accès refusé (${r.status}) — clé absente, invalide ou hôte non autorisé`);
  if (r.status >= 500) throw new Unavailable(`${provider}: erreur serveur ${r.status}`);
  if (r.status !== 200) throw new Unavailable(`${provider}: HTTP ${r.status} ${text(r)}`);
}

const bearer = (name) => (process.env[name] ? { Authorization: `Bearer ${process.env[name]}` } : {});

export const PROVIDERS = {
  pollinations: {
    id: 'pollinations',
    paid: false,
    note: 'Clé gratuite (enter.pollinations.ai) : en secret réseau de l’environnement pour gen.pollinations.ai (injectée par le proxy) ou variable POLLINATIONS_API_KEY.',
    async models() {
      const r = curl('https://gen.pollinations.ai/image/models', { headers: bearer('POLLINATIONS_API_KEY'), timeout: 30 });
      classify(r, 'pollinations');
      const j = JSON.parse(r.buf.toString('utf8'));
      return (Array.isArray(j) ? j : (j.models ?? []))
        .map((m) => (typeof m === 'string' ? m : (m.name ?? m.id)))
        .filter((n) => !/video|seedance|kling|veo|wan-|heygen|sfx|lipsync|happy|ltx|kandinsky-6|omni/i.test(n));
    },
    /** Catalogue complet (prix en « pollen », paid_only) — jamais de clé affichée. */
    async catalog() {
      const r = curl('https://gen.pollinations.ai/image/models', { headers: bearer('POLLINATIONS_API_KEY'), timeout: 30 });
      classify(r, 'pollinations');
      return JSON.parse(r.buf.toString('utf8')).filter((m) => m.category === 'image' && (m.output_modalities ?? []).includes('image'));
    },
    /** Restrictions de la clé injectée par le proxy (jamais la clé elle-même) : `questPollenOnly` doit être vrai pour toute génération Quest. */
    async keyInfo() {
      const r = curl('https://gen.pollinations.ai/account/key', { headers: bearer('POLLINATIONS_API_KEY'), timeout: 30 });
      classify(r, 'pollinations');
      const j = JSON.parse(r.buf.toString('utf8'));
      return {
        valid: j.valid === true,
        questPollenOnly: j.questPollenOnly === true,
        pollenBudget: j.pollenBudget ?? null,
        models: j.permissions?.models ?? null,
      };
    },
    /** Solde : palier gratuit (tier) et solde payant (paid) séparés. */
    async balance() {
      const r = curl('https://gen.pollinations.ai/account/balance', { headers: bearer('POLLINATIONS_API_KEY'), timeout: 30 });
      classify(r, 'pollinations');
      const j = JSON.parse(r.buf.toString('utf8'));
      return { total: j.balance, tier: j.accountBalance?.tier ?? null, paid: j.accountBalance?.paid ?? null };
    },
    /** Refuse tout modèle payant (paid_only) ou au coût incertain/trop élevé pour le palier gratuit, sauf --confirm-paid. */
    async guard(job, confirmPaid) {
      const m = (await this.catalog()).find((x) => x.name === job.model);
      if (!m) throw new Error(`modèle inconnu : ${job.model}`);
      const price = Number(m.pricing?.completionImageTokens);
      if (m.paid_only && !confirmPaid) throw new Error(`${job.model} est réservé au solde PAYANT : refusé sans --confirm-paid`);
      if (!m.flat_rate && !confirmPaid)
        throw new Error(`${job.model} : tarif à la consommation (coût incertain) : refusé sans --confirm-paid`);
      if (!Number.isFinite(price)) throw new Error(`${job.model} : prix inconnu, refusé`);
      const b = await this.balance();
      if (!confirmPaid && (b.tier ?? 0) < price)
        throw new Error(`palier gratuit insuffisant (${b.tier} < ${price} pollen) : rien n'est dépensé`);
      return { price, balance: b };
    },
    async generate({ prompt, width, height, seed, model, paidModel }) {
      const q = `model=${encodeURIComponent(model)}&width=${width}&height=${height}&seed=${seed}&nologo=true`;
      const r = curl(`https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${q}`, { headers: bearer('POLLINATIONS_API_KEY') });
      if ((r.status === 404 || r.status === 400) && !paidModel) {
        // Ancien point d'entrée (sans clé, limité) en repli explicite.
        const r2 = curl(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${q.replace(/model=[^&]+/, 'model=flux')}`);
        classify(r2, 'pollinations');
        return { buffer: r2.buf, mime: r2.type };
      }
      classify(r, 'pollinations');
      return { buffer: r.buf, mime: r.type };
    },
  },
  huggingface: {
    id: 'huggingface',
    paid: false,
    note: 'Jeton HF_TOKEN (lecture/inférence), crédit gratuit mensuel faible ; hôte router.huggingface.co à autoriser.',
    async models() {
      return ['black-forest-labs/FLUX.1-schnell', 'stabilityai/stable-diffusion-xl-base-1.0'];
    },
    async generate({ prompt, width, height, seed, model }) {
      const r = curl(`https://router.huggingface.co/hf-inference/models/${model}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'image/png', ...bearer('HF_TOKEN') },
        body: JSON.stringify({ inputs: prompt, parameters: { width, height, seed } }),
      });
      classify(r, 'huggingface');
      return { buffer: r.buf, mime: r.type };
    },
  },
  comfyui: {
    id: 'comfyui',
    paid: false,
    note: 'ComfyUI local (COMFYUI_URL, ex. http://127.0.0.1:8188). Utilisable depuis un poste disposant d’un GPU ; inactif dans le cloud.',
    async models() {
      return ['workflow-defaut'];
    },
    async generate() {
      throw new Unavailable('comfyui : non configuré (COMFYUI_URL absent) — voir docs/GUIDE-GENERATION-IMAGES.md');
    },
  },
  gemini: {
    id: 'gemini',
    paid: true,
    note: 'PAYANT : API Gemini/Imagen (facturation activée par l’utilisateur). Refusé sans --confirm-paid.',
    async models() {
      return ['gemini-2.5-flash-image', 'imagen-4.0-generate-001'];
    },
    async generate({ prompt, model }) {
      if (!process.env.GEMINI_API_KEY)
        throw new Unavailable('gemini: GEMINI_API_KEY absente (secret réseau generativelanguage.googleapis.com)');
      const r = curl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      });
      classify(r, 'gemini');
      const part = JSON.parse(r.buf.toString('utf8')).candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
      if (!part) throw new Unavailable('gemini: aucune image dans la réponse');
      return { buffer: Buffer.from(part.inlineData.data, 'base64'), mime: part.inlineData.mimeType };
    },
  },
};
