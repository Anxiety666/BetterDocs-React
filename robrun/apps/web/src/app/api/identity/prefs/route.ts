import { getDeps } from '@/server/deps';
import { handleIdentityPrefsGet, handleIdentityPrefsSave } from '@/server/handlers/identity';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleIdentityPrefsGet(getDeps(), req);
export const PUT = (req: Request) => handleIdentityPrefsSave(getDeps(), req);
