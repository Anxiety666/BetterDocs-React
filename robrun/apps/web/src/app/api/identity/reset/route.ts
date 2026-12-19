import { getDeps } from '@/server/deps';
import { handleIdentityReset } from '@/server/handlers/identity';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleIdentityReset(getDeps(), req);
