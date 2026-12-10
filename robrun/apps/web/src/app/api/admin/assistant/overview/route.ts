import { getDeps } from '@/server/deps';
import { handleAssistantAdminOverview } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAssistantAdminOverview(getDeps(), req);
