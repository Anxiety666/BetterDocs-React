import { getDeps } from '@/server/deps';
import { handleTreasurySummary } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleTreasurySummary(getDeps(), req);
