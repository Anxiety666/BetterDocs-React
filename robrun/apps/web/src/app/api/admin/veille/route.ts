import { getDeps } from '@/server/deps';
import { handleLiveDashboard, handleLiveRefresh } from '@/server/handlers/academy';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleLiveDashboard(getDeps(), req);
export const POST = (req: Request) => handleLiveRefresh(getDeps(), req);
