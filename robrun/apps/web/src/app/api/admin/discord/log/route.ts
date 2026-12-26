import { getDeps } from '@/server/deps';
import { handleCenterLog } from '@/server/handlers/discord-center';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCenterLog(getDeps(), req);
