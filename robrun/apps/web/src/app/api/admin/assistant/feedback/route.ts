import { getDeps } from '@/server/deps';
import { handleAssistantFeedbackList } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAssistantFeedbackList(getDeps(), req);
