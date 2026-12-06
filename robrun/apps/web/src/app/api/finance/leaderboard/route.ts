import { getDeps } from '@/server/deps';
import { handleFinanceLeaderboard } from '@/server/handlers/finance';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  return handleFinanceLeaderboard(getDeps(), req);
}
