import { getDeps } from '@/server/deps';
import { handleIntelOverview } from '@/server/handlers/intel';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleIntelOverview(getDeps(), req);
