import { getDeps } from '@/server/deps';
import { handleAssistantPreference } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handleAssistantPreference(getDeps(), req);
