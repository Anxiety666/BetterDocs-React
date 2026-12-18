import { getDeps } from '@/server/deps';
import { handleProgressionTrophies } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleProgressionTrophies(getDeps(), req);
