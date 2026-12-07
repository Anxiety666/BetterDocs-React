import { getDeps } from '@/server/deps';
import { handleCompareSessions } from '@/server/handlers/sessions';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCompareSessions(getDeps(), req);
