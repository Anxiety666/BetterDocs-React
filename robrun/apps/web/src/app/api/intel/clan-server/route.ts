import { getDeps } from '@/server/deps';
import { handleSelectClanServer } from '@/server/handlers/intel';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleSelectClanServer(getDeps(), req);
