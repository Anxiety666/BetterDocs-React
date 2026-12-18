import { getDeps } from '@/server/deps';
import { handleAdminProgression } from '@/server/handlers/progression';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleAdminProgression(getDeps(), req);
