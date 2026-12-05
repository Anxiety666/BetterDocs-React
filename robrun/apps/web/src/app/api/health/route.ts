import { getDeps } from '@/server/deps';
import { handleHealth } from '@/server/handlers/health';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleHealth(getDeps(), req);
