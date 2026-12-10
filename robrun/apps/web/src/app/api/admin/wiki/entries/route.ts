import { getDeps } from '@/server/deps';
import { handleWikiAdminList } from '@/server/handlers/wiki-admin';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleWikiAdminList(getDeps(), req);
