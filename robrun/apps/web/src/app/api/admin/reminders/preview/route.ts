import { getDeps } from '@/server/deps';
import { handlePreviewReminder } from '@/server/handlers/reminders';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handlePreviewReminder(getDeps(), req);
