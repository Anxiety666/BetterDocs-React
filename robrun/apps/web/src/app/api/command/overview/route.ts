import { getDeps } from '@/server/deps';
import { handleCommandOverview } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCommandOverview(getDeps(), req);
