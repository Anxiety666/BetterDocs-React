import { getDeps } from '@/server/deps';
import { handleProgressionHistory } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleProgressionHistory(getDeps(), req);
