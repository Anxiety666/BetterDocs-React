import { getDeps } from '@/server/deps';
import { handleCommandCalendar } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCommandCalendar(getDeps(), req);
