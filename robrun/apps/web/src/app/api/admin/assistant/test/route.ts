import { getDeps } from '@/server/deps';
import { handleAssistantAdminTest } from '@/server/handlers/assistant';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAssistantAdminTest(getDeps(), req);
