import { getDeps } from '@/server/deps';
import { handleRecordEntry } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleRecordEntry(getDeps(), req);
