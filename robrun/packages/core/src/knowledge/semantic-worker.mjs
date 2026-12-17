// Processus enfant du moteur sémantique (JavaScript pur, aucune dépendance au dépôt). Protocole IPC :
//   parent → { id, op: 'encode', texts: string[], kind: 'query' | 'passage' }   enfant → { id, ok: true, vectors } | { id, ok: false, error }
//   démarrage : le parent passe le modèle dans MODEL ; l'enfant répond { ready: true } une fois chargé.
// Le paquet `@huggingface/transformers` doit être installé (hors dépôt, `npm i --no-save`). Aucun texte n'est écrit sur le disque.
const MODEL = process.env.ASSISTANT_SEMANTIC_MODEL || 'Xenova/multilingual-e5-small';
const prefixed = /e5/i.test(MODEL);
let extractor;
try {
  const { pipeline } = await import('@huggingface/transformers');
  extractor = await pipeline('feature-extraction', MODEL, {
    dtype: 'q8',
    session_options: { enableCpuMemArena: false, intraOpNumThreads: 1 },
  });
  process.send?.({ ready: true });
} catch (e) {
  process.send?.({ ready: false, error: String(e?.message ?? e).slice(0, 200) });
  process.exit(1);
}
process.on('message', async (m) => {
  if (!m || m.op !== 'encode') return;
  try {
    const texts = m.texts.map((t) => (prefixed ? `${m.kind}: ${t}` : t));
    const out = await extractor(texts, { pooling: 'mean', normalize: true });
    process.send?.({ id: m.id, ok: true, vectors: out.tolist() });
  } catch (e) {
    process.send?.({ id: m.id, ok: false, error: String(e?.message ?? e).slice(0, 200) });
  }
});
process.on('disconnect', () => process.exit(0));
