import { getDeps } from '@/server/deps';
import { handleGetAnnouncementDiscord, handlePutAnnouncementDiscord } from '@/server/handlers/announcement-discord';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetAnnouncementDiscord(getDeps(), req);
export const PUT = (req: Request) => handlePutAnnouncementDiscord(getDeps(), req);
