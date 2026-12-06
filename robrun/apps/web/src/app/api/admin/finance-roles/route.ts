import { getDeps } from '@/server/deps';
import { handleApplyFinanceRoles, handleGetFinanceRoles } from '@/server/handlers/finance';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  return handleGetFinanceRoles(getDeps(), req);
}

export function POST(req: Request) {
  return handleApplyFinanceRoles(getDeps(), req);
}
