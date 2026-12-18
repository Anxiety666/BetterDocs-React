import { getDeps } from '@/server/deps';
import { handleProgressionLeaderboard } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleProgressionLeaderboard(getDeps(), req);
