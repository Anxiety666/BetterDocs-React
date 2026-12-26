import { getDeps } from '@/server/deps';
import { handleCenterPrefsGet, handleCenterPrefsPut } from '@/server/handlers/discord-center-live';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCenterPrefsGet(getDeps(), req);
export const PUT = (req: Request) => handleCenterPrefsPut(getDeps(), req);
