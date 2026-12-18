import { getDeps } from '@/server/deps';
import { handleProgressionClan } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleProgressionClan(getDeps(), req);
