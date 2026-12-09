import { getDeps } from '@/server/deps';
import { handlePutReminderSettings } from '@/server/handlers/reminders';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handlePutReminderSettings(getDeps(), req);
