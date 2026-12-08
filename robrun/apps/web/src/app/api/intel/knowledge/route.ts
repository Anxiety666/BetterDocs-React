import { getDeps } from '@/server/deps';
import { handleIntelKnowledge } from '@/server/handlers/intel';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleIntelKnowledge(getDeps(), req);
