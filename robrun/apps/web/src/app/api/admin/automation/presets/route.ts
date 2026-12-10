import { getDeps } from '@/server/deps';
import { handleGetAutomationPresets } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetAutomationPresets(getDeps(), req);
