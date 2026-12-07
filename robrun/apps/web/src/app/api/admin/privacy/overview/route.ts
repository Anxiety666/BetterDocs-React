import { getDeps } from '@/server/deps';
import { handleAdminOverview } from '@/server/handlers/privacy';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAdminOverview(getDeps(), req);
