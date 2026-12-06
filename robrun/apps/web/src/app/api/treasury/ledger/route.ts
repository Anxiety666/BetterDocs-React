import { getDeps } from '@/server/deps';
import { handleTreasuryLedger } from '@/server/handlers/treasury';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleTreasuryLedger(getDeps(), req);
