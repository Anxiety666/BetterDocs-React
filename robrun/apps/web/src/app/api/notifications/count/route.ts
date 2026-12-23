import { getDeps } from '@/server/deps';
import { handleNotificationsCount } from '@/server/handlers/notifications';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleNotificationsCount(getDeps(), req);
