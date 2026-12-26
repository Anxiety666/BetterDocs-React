import { getDeps } from '@/server/deps';
import { handleModOverview } from '@/server/handlers/discord-center-extra';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleModOverview(getDeps(), req);
