import { getDeps } from '@/server/deps';
import { handleNotificationPrefsGet, handleNotificationPrefsSave } from '@/server/handlers/notifications';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleNotificationPrefsGet(getDeps(), req);
export const PUT = (req: Request) => handleNotificationPrefsSave(getDeps(), req);
