import { getDeps } from '@/server/deps';
import { handleIdentityGet, handleIdentitySave } from '@/server/handlers/identity';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleIdentityGet(getDeps(), req);
export const PUT = (req: Request) => handleIdentitySave(getDeps(), req);
