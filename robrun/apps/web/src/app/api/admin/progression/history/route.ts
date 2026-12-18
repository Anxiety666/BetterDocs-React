import { getDeps } from '@/server/deps';
import { handleAdminProgressionHistory } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAdminProgressionHistory(getDeps(), req);
