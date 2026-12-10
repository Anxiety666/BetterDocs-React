import { ENGINE_LABEL_FR, SUGGESTED_QUESTIONS, getHistoryPreference, listConversations } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AssistantClient } from '@/components/assistant/assistant-client';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ZOBIUM INTELLIGENCE' };

export default async function ZobiumIntelligencePage() {
  const ctx = await requireRoute('/zobium-intelligence');
  const db = getDeps().prisma;
  const [conversations, saveHistory] = await Promise.all([listConversations(db, ctx.user.id), getHistoryPreference(db, ctx.user.id)]);
  return (
    <AppShell
      ctx={ctx}
      current="/zobium-intelligence"
      title="ZOBIUM INTELLIGENCE"
      subtitle="Posez vos questions sur ROB RUN : l’assistant croise les fiches de l’encyclopédie et cite ses sources."
    >
      <AssistantClient
        csrf={ctx.csrfToken}
        initialConversations={conversations}
        initialSaveHistory={saveHistory}
        suggestions={SUGGESTED_QUESTIONS.map((s) => s.question)}
        engineLabel={ENGINE_LABEL_FR}
        canReview={ctx.permissions.has('wiki.edit')}
      />
    </AppShell>
  );
}
