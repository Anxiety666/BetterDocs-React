import { getDeps } from '@/server/deps';
import { handleWikiSuggest } from '@/server/handlers/wiki';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleWikiSuggest(getDeps(), req);
