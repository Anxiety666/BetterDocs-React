import { getDeps } from '@/server/deps';
import { handleListSessions } from '@/server/handlers/sessions';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListSessions(getDeps(), req);
