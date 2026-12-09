import { getDeps } from '@/server/deps';
import { handleGetReminders } from '@/server/handlers/reminders';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetReminders(getDeps(), req);
