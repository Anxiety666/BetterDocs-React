import { getDeps } from '@/server/deps';
import { handleCenterOverview } from '@/server/handlers/discord-center';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCenterOverview(getDeps(), req);
