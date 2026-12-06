import { getDeps } from '@/server/deps';
import { handleApplyRecruitRole } from '@/server/handlers/finance';

export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return handleApplyRecruitRole(getDeps(), req);
}
