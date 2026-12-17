import { getDeps } from '@/server/deps';
import { handleAssistantInsights } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAssistantInsights(getDeps(), req);
