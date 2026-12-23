import { getDeps } from '@/server/deps';
import { handleNotificationsRead } from '@/server/handlers/notifications';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleNotificationsRead(getDeps(), req);
