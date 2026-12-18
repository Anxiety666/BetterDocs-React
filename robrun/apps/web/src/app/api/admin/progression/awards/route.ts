import { getDeps } from '@/server/deps';
import { handleAdminProgressionManual } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleAdminProgressionManual(getDeps(), req);
