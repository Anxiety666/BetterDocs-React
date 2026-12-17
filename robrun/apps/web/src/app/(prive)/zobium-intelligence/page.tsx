import {
  ENGINE_LABEL_FR,
  ENGINE_LABEL_LLM_FR,
  SUGGESTED_QUESTIONS,
  getHistoryPreference,
  listConversations,
  loadLlmSettings,
} from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AssistantClient } from '@/components/assistant/assistant-client';
import { getDeps } from '@/server/deps';
import { getWebLlm } from '@/server/llm';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ZOBIUM INTELLIGENCE' };

export default async function ZobiumIntelligencePage() {
  const ctx = await requireRoute('/zobium-intelligence');
  const db = getDeps().prisma;
  const [conversations, saveHistory, llmSettings] = await Promise.all([
    listConversations(db, ctx.user.id),
    getHistoryPreference(db, ctx.user.id),
    loadLlmSettings(db),
  ]);
  const llmActive = getWebLlm(getDeps()).env.envAllowed && llmSettings.enabled && llmSettings.mode !== 'sans_ia';
  return (
    <AppShell ctx={ctx} current="/zobium-intelligence" title="ZOBIUM INTELLIGENCE">
      <AssistantClient
        csrf={ctx.csrfToken}
        initialConversations={conversations}
        initialSaveHistory={saveHistory}
        suggestions={SUGGESTED_QUESTIONS.map((s) => s.question)}
        engineLabel={llmActive ? ENGINE_LABEL_LLM_FR : ENGINE_LABEL_FR}
        canReview={ctx.permissions.has('wiki.edit')}
        canPrepareOperation={ctx.permissions.has('events.create')}
      />
    </AppShell>
  );
}
