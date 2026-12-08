import { getDeps } from '@/server/deps';
import { handleGetAutomation } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetAutomation(getDeps(), req);
