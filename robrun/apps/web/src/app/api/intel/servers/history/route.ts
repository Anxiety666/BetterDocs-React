import { getDeps } from '@/server/deps';
import { handleIntelServerHistory } from '@/server/handlers/intel';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleIntelServerHistory(getDeps(), req);
