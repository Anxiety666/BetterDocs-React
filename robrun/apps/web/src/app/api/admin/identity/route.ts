import { getDeps } from '@/server/deps';
import { handleAdminIdentity } from '@/server/handlers/identity';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAdminIdentity(getDeps(), req);
