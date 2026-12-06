import { getDeps } from '@/server/deps';
import { handleGetLogo } from '@/server/handlers/settings';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleGetLogo(getDeps(), req);
