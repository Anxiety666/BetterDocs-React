import { getDeps } from '@/server/deps';
import { handleAdminProgressionResync } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAdminProgressionResync(getDeps(), req);
