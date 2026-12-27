import { getDeps } from '@/server/deps';
import { handleManagerOverview } from '@/server/handlers/manager';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleManagerOverview(getDeps(), req);
