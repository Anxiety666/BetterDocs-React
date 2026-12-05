import { getDeps } from '@/server/deps';
import { handleSearchUsers } from '@/server/handlers/admin';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleSearchUsers(getDeps(), req);
