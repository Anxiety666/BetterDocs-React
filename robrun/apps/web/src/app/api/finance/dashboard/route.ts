import { getDeps } from '@/server/deps';
import { handleClanFinance } from '@/server/handlers/finance';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  return handleClanFinance(getDeps(), req);
}
