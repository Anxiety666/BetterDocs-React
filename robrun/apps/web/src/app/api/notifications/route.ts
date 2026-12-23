import { getDeps } from '@/server/deps';
import { handleNotificationsList } from '@/server/handlers/notifications';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleNotificationsList(getDeps(), req);
