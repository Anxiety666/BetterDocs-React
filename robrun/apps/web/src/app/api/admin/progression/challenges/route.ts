import { getDeps } from '@/server/deps';
import { handleAdminProgressionChallengeNew } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAdminProgressionChallengeNew(getDeps(), req);
