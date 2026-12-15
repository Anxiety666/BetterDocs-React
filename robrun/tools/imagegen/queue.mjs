// File d'attente de génération d'images (fournisseur gratuit, limites respectées). Usage :
//   node imagegen/queue.mjs --scene=login [--seed=1291] [--attempt=1] [--provider=pollinations]
// Écrit l'ORIGINAL dans assets/illustrations/originaux/<scene>.jpg (jamais écrasé : --attempt crée <scene>-vN.jpg)
// et la provenance dans assets/illustrations/provenance/<scene>[-vN].json. Aucune donnée privée dans les prompts.
// Rythme : >= 50 s entre deux appels, attente progressive sur 402/429 (jamais de contournement : pas de rotation d'IP/en-têtes).
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const cfg = JSON.parse(fs.readFileSync(path.join(here, 'prompts.json'), 'utf8'));
const scene = arg('scene', '');
const s = cfg.scenes[scene];
if (!s) {
  console.error(`Scène inconnue : ${scene}`);
  process.exit(2);
}
const seed = Number(arg('seed', '1291'));
const attempt = Number(arg('attempt', '1'));
const provider = arg('provider', 'pollinations');
const prompt = `${s.subject}, ${cfg.style}`;
const base = attempt > 1 ? `${scene}-v${attempt}` : scene;
const outDir = path.join(root, 'assets/illustrations/originaux', attempt > 1 ? 'alternatives' : '');
fs.mkdirSync(outDir, { recursive: true });
const outImg = path.join(outDir, `${base}.jpg`);
if (fs.existsSync(outImg)) {
  console.error(`Refus d'écraser ${outImg}`);
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let waitMs = 50_000;
for (let t = 1; t <= 12; t++) {
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${s.width}&height=${s.height}&model=flux&seed=${seed}&nologo=true`;
  // curl respecte le proxy et le magasin de certificats de l'environnement (fetch de Node les ignore).
  const tmp = path.join(os.tmpdir(), `imagegen-${process.pid}.bin`);
  const r = spawnSync('curl', ['-sS', '-m', '180', '-o', tmp, '-w', '%{http_code} %{content_type}', url], { encoding: 'utf8' });
  const [code, type = ''] = (r.stdout ?? '').split(' ');
  const body = fs.existsSync(tmp) ? fs.readFileSync(tmp) : Buffer.alloc(0);
  const res = { ok: code === '200', status: Number(code) || 0, text: async () => body.toString('utf8') + (r.stderr ?? '') };
  if (res.ok && type.startsWith('image/')) {
    fs.writeFileSync(outImg, body);
    fs.writeFileSync(
      path.join(root, 'assets/illustrations/provenance', `${base}.json`),
      JSON.stringify(
        {
          scene,
          provider,
          model: 'flux (via Pollinations)',
          prompt,
          seed,
          width: s.width,
          height: s.height,
          attempt,
          generatedAt: new Date().toISOString(),
          licence: 'À confirmer auprès du fournisseur (conditions Pollinations)',
          note: 'Image générée par IA, jamais une capture officielle ROB RUN.',
        },
        null,
        2,
      ),
    );
    console.log(`OK ${base} (${body.length} octets)`);
    process.exit(0);
  }
  console.log(`Tentative ${t} : HTTP ${res.status} ${(await res.text()).slice(0, 90)} — attente ${Math.round(waitMs / 1000)} s`);
  await sleep(waitMs);
  waitMs = Math.min(waitMs * 1.5, 300_000);
}
console.error('Échec : limite fournisseur persistante. Clé gratuite ou autre fournisseur nécessaire.');
process.exit(1);
