import { getDeps } from '@/server/deps';
import { handleEventHistory } from '@/server/handlers/events';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleEventHistory(getDeps(), req);
