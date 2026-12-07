import { getDeps } from '@/server/deps';
import { handlePreviewAnnouncement } from '@/server/handlers/announcement-discord';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handlePreviewAnnouncement(getDeps(), req);
