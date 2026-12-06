import { getDeps } from '@/server/deps';
import { handleCreateAnnouncement, handleListManaged } from '@/server/handlers/announcements';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleListManaged(getDeps(), req);
export const POST = (req: Request) => handleCreateAnnouncement(getDeps(), req);
