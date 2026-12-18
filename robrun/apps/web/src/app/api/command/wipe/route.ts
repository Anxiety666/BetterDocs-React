import { getDeps } from '@/server/deps';
import { handleWipePrep } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleWipePrep(getDeps(), req);
