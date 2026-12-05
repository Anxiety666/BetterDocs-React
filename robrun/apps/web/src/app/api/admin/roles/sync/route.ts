import { getDeps } from '@/server/deps';
import { handleSyncRoles } from '@/server/handlers/admin';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleSyncRoles(getDeps(), req);
