import { getDeps } from '@/server/deps';
import { handleAutomationRuns } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAutomationRuns(getDeps(), req);
