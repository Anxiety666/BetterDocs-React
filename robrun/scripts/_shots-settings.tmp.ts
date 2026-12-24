import { getPrisma } from '@robrun/db';
import { defaultLlmSettings, saveLlmSettings } from '@robrun/core';
async function main() {
  const prisma = getPrisma();
  const s = defaultLlmSettings();
  s.enabled = true;
  s.order = ['simulated'];
  s.providers.simulated = { ...s.providers.simulated!, enabled: true };
  await saveLlmSettings(prisma, s);
  console.log('réglages LLM de démonstration écrits (fournisseur simulé seulement)');
  await prisma.$disconnect();
}
void main();
