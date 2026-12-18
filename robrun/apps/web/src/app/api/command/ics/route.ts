import { getDeps } from '@/server/deps';
import { handleCommandIcs } from '@/server/handlers/command';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCommandIcs(getDeps(), req);
