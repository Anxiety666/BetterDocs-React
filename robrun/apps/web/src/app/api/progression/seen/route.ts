import { getDeps } from '@/server/deps';
import { handleProgressionSeen } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleProgressionSeen(getDeps(), req);
