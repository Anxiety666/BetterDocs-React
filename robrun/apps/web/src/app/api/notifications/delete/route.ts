import { getDeps } from '@/server/deps';
import { handleNotificationsDelete } from '@/server/handlers/notifications';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleNotificationsDelete(getDeps(), req);
