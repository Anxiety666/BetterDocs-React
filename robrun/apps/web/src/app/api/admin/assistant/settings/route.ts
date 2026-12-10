import { getDeps } from '@/server/deps';
import { handleAssistantAdminSettings } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handleAssistantAdminSettings(getDeps(), req);
