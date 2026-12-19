// Contrôles objectifs d'une image générée (dimensions, poids, contraste, luminosité). Le jugement artistique reste humain/visuel.
import sharp from 'sharp';

export async function inspect(buffer, cfg, expected) {
  const problems = [];
  let meta;
  try {
    meta = await sharp(buffer).metadata();
  } catch {
    return { ok: false, problems: ['fichier illisible (pas une image valide)'] };
  }
  if (!['jpeg', 'png', 'webp'].includes(meta.format ?? '')) problems.push(`format inattendu : ${meta.format}`);
  if ((meta.width ?? 0) < cfg.minWidth || (meta.height ?? 0) < cfg.minHeight)
    problems.push(`dimensions trop faibles : ${meta.width}×${meta.height}`);
  if (expected && meta.width && meta.height) {
    const ratio = meta.width / meta.height;
    const want = expected.width / expected.height;
    if (Math.abs(ratio - want) / want > 0.05) problems.push(`ratio ${ratio.toFixed(2)} ≠ ${want.toFixed(2)} attendu`);
  }
  if (buffer.length < cfg.minBytes) problems.push(`poids suspect (${buffer.length} o) : image presque vide ?`);
  const st = await sharp(buffer).stats();
  const luma = st.channels.slice(0, 3).reduce((n, c) => n + c.mean, 0) / 3;
  const sd = st.channels.slice(0, 3).reduce((n, c) => n + c.stdev, 0) / 3;
  if (sd < cfg.minLumaStdDev) problems.push(`contraste trop faible (écart-type ${sd.toFixed(1)}) : image plate`);
  if (luma > cfg.maxMeanLuma && expected?.kind !== 'icon-sheet')
    problems.push(`trop claire (luminance moyenne ${luma.toFixed(0)}) : le thème du site est sombre`);
  return {
    ok: problems.length === 0,
    problems,
    width: meta.width,
    height: meta.height,
    format: meta.format,
    bytes: buffer.length,
    meanLuma: Math.round(luma),
    contrastSd: Number(sd.toFixed(1)),
  };
}
