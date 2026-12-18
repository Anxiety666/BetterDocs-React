import { getDeps } from '@/server/deps';
import { handleProgressionSeasons } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleProgressionSeasons(getDeps(), req);
