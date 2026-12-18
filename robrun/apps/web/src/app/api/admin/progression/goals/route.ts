import { getDeps } from '@/server/deps';
import { handleAdminProgressionGoalNew } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAdminProgressionGoalNew(getDeps(), req);
