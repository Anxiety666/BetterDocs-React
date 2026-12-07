import { getDeps } from '@/server/deps';
import { handleCreateEvent, handleListEvents } from '@/server/handlers/events';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListEvents(getDeps(), req);
export const POST = (req: Request) => handleCreateEvent(getDeps(), req);
