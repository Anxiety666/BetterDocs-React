import { getDeps } from '@/server/deps';
import { handleCorrectionTargets } from '@/server/handlers/corrections';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCorrectionTargets(getDeps(), req);
