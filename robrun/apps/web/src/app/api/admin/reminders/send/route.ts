import { getDeps } from '@/server/deps';
import { handleSendReminders } from '@/server/handlers/reminders';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleSendReminders(getDeps(), req);
