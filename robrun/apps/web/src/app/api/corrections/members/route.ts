import { getDeps } from '@/server/deps';
import { handleCorrectionMembers } from '@/server/handlers/corrections';

export const dynamic = 'force-dynamic';
export const GET = (req: Request) => handleCorrectionMembers(getDeps(), req);
