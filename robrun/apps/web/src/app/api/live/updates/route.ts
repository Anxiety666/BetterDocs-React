import { getDeps } from '@/server/deps';
import { handleLiveUpdates } from '@/server/handlers/live';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleLiveUpdates(getDeps(), req);
