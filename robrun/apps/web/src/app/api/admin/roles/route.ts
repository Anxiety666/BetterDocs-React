import { getDeps } from '@/server/deps';
import { handleListRoles } from '@/server/handlers/admin';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListRoles(getDeps(), req);
