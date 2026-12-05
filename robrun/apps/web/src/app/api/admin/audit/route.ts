import { getDeps } from '@/server/deps';
import { handleListAudit } from '@/server/handlers/admin';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListAudit(getDeps(), req);
