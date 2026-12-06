import { getDeps } from '@/server/deps';
import { handleListMembers } from '@/server/handlers/members';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListMembers(getDeps(), req);
