import { getDeps } from '@/server/deps';
import { handlePutGoal } from '@/server/handlers/automation';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handlePutGoal(getDeps(), req);
