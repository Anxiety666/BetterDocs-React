import { getDeps } from '@/server/deps';
import { handleSetLogo } from '@/server/handlers/settings';

export const dynamic = 'force-dynamic';
export const PUT = (req: Request) => handleSetLogo(getDeps(), req);
