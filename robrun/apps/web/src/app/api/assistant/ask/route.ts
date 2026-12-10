import { getDeps } from '@/server/deps';
import { handleAssistantAsk } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAssistantAsk(getDeps(), req);
