import { getDeps } from '@/server/deps';
import { handleIntelServers } from '@/server/handlers/intel';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleIntelServers(getDeps(), req);
