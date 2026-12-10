import { getDeps } from '@/server/deps';
import { handleWikiAdminImport } from '@/server/handlers/wiki-admin';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleWikiAdminImport(getDeps(), req);
