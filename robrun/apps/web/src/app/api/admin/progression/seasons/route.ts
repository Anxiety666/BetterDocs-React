import { getDeps } from '@/server/deps';
import { handleAdminProgressionSeasonCreate } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAdminProgressionSeasonCreate(getDeps(), req);
