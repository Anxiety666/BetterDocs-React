import { getDeps } from '@/server/deps';
import { handleSearch } from '@/server/handlers/search';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleSearch(getDeps(), req);
