import { getDeps } from '@/server/deps';
import { handleListAnnouncements } from '@/server/handlers/announcements';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListAnnouncements(getDeps(), req);
