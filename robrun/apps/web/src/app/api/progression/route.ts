import { getDeps } from '@/server/deps';
import { handleProgressionOverview } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleProgressionOverview(getDeps(), req);
