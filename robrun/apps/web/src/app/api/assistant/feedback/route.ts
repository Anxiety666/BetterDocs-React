import { getDeps } from '@/server/deps';
import { handleAssistantFeedback } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAssistantFeedback(getDeps(), req);
