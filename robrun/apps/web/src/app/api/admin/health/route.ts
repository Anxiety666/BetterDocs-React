import { getDeps } from '@/server/deps';
import { handleAdminHealth } from '@/server/handlers/admin-health';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAdminHealth(getDeps(), req);
