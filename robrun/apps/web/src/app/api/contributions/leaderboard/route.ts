import { getDeps } from '@/server/deps';
import { handleLeaderboard } from '@/server/handlers/contributions';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleLeaderboard(getDeps(), req);
