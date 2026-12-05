import { getDeps } from '@/server/deps';
import { handleLogout } from '@/server/handlers/auth';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleLogout(getDeps(), req);
